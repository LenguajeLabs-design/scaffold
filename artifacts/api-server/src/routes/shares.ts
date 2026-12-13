import { Router, type IRouter, type Response } from "express";
import { GenerateLessonPlanResponse } from "@workspace/api-zod";
import { AccessError, authenticate } from "../lib/auth";
import { parsePlanSettings } from "../lib/plan-settings";
import {
  createShare,
  deleteAllShares,
  deleteShare,
  listShares,
  readShare,
  ShareLimitError,
  SHARE_ID_PATTERN,
  MAX_ACTIVE_SHARES,
} from "../lib/share-store";

const router: IRouter = Router();
export const MAX_SNAPSHOT_BYTES = 60_000;

function text(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.length <= max ? value : undefined;
}

const DIAGNOSIS_TEXT = [
  "learningGoal",
  "languageDemand",
  "likelyBarrier",
  "chosenScaffold",
  "classroomEvidence",
  "evidenceToGather",
  "studentOwnedWork",
  "fadeWhen",
  "changeOrIncreaseWhen",
];

function parseDiagnosis(value: unknown) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("diagnosis");
  const raw = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of DIAGNOSIS_TEXT) {
    if (raw[key] === undefined) continue;
    const field = text(raw[key], 4000);
    if (field === undefined) throw new Error("diagnosis");
    result[key] = field;
  }
  const ids = raw.selectedAlternativeIds;
  if (!Array.isArray(ids) || ids.length > 20 || !ids.every((id) => typeof id === "string" && id.length <= 80)) throw new Error("diagnosis");
  result.selectedAlternativeIds = ids;
  if (raw.judgmentStatus !== undefined) {
    if (raw.judgmentStatus !== "supported" && raw.judgmentStatus !== "provisional") throw new Error("diagnosis");
    result.judgmentStatus = raw.judgmentStatus;
  }
  return result;
}

function parseTiming(value: unknown) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("timing");
  const raw = value as Record<string, unknown>;
  const minutes = raw.stepMinutes;
  if (
    !Number.isInteger(raw.lessonLength) || (raw.lessonLength as number) < 1 || (raw.lessonLength as number) > 1440 ||
    !minutes || typeof minutes !== "object" || Array.isArray(minutes)
  ) throw new Error("timing");
  const stepMinutes: Record<string, number> = {};
  for (const [key, minute] of Object.entries(minutes)) {
    if (!["warmUp", "mainActivity", "speakingActivity", "exitTicket"].includes(key) || !Number.isInteger(minute) || (minute as number) < 0 || (minute as number) > 1440) throw new Error("timing");
    stepMinutes[key] = minute as number;
  }
  return { lessonLength: raw.lessonLength, stepMinutes };
}

/**
 * Accepts only the known fields of a shared plan. Unknown fields are dropped,
 * so a link can never carry account details or anything the app didn't put there.
 */
export function parseSharedSnapshot(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const lesson = GenerateLessonPlanResponse.safeParse(raw.lesson);
  const gradeLevel = text(raw.gradeLevel, 50);
  const languageSupportLevel = text(raw.languageSupportLevel, 10);
  const topic = text(raw.topic, 200);
  const unitProfile = raw.unitProfile == null ? undefined : text(raw.unitProfile, 200);
  if (!lesson.success || !gradeLevel || !languageSupportLevel || topic === undefined || (raw.unitProfile != null && unitProfile === undefined)) return null;
  try {
    const snapshot = {
      lesson: lesson.data,
      gradeLevel,
      languageSupportLevel,
      topic,
      ...(unitProfile ? { unitProfile } : {}),
      ...(raw.planningDiagnosis !== undefined ? { planningDiagnosis: parseDiagnosis(raw.planningDiagnosis) } : {}),
      ...(raw.lessonTiming !== undefined ? { lessonTiming: parseTiming(raw.lessonTiming) } : {}),
      ...(raw.planSettings !== undefined ? { planSettings: parsePlanSettings(raw.planSettings) } : {}),
    };
    return snapshot;
  } catch {
    return null;
  }
}

function failure(res: Response, error: unknown) {
  if (error instanceof AccessError) {
    res.status(401).json({ error: error.message });
    return;
  }
  if (error instanceof ShareLimitError) {
    res.status(409).json({
      error: `You have ${MAX_ACTIVE_SHARES} working share links. Turn some off before making a new one.`,
      code: "share_limit",
    });
    return;
  }
  res.status(503).json({ error: "Sharing is unavailable right now. Copy or print the plan instead." });
}

router.post("/shares", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req);
    const snapshot = parseSharedSnapshot(req.body?.plan);
    if (!snapshot) {
      res.status(400).json({ error: "This plan couldn't be shared. Copy or print it instead." });
      return;
    }
    if (Buffer.byteLength(JSON.stringify(snapshot)) > MAX_SNAPSHOT_BYTES) {
      res.status(413).json({ error: "This plan is too large for a working share link. Copy the plan or print it to share it instead." });
      return;
    }
    const title = String((snapshot.lesson as { title?: unknown }).title ?? "").slice(0, 200) || "Shared plan";
    res.status(201).json({ share: await createShare(actor, title, snapshot) });
  } catch (error) {
    failure(res, error);
  }
});

router.get("/shares", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req);
    res.json({ shares: await listShares(actor) });
  } catch (error) {
    failure(res, error);
  }
});

// Opening a link needs no sign-in: the unguessable link is the permission.
router.get("/shares/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  if (!SHARE_ID_PATTERN.test(req.params.id)) {
    res.status(404).json({ error: "This link was turned off or has expired." });
    return;
  }
  try {
    const share = await readShare(req.params.id);
    if (!share) {
      res.status(404).json({ error: "This link was turned off or has expired." });
      return;
    }
    res.json({ plan: share.snapshot, expiresAt: share.expiresAt });
  } catch (error) {
    failure(res, error);
  }
});

router.delete("/shares", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req);
    await deleteAllShares(actor);
    res.status(204).end();
  } catch (error) {
    failure(res, error);
  }
});

router.delete("/shares/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req);
    if (SHARE_ID_PATTERN.test(req.params.id)) await deleteShare(actor, req.params.id);
    // Same answer whether or not the link existed, so ids can't be probed.
    res.status(204).end();
  } catch (error) {
    failure(res, error);
  }
});

export default router;
