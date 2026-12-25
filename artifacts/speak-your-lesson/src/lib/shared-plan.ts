import { settingsForPlan, readPlanSettings, type PlanSettings } from "./plan-settings";
import { printMaterials } from "./lesson-print-presentation";
import { cleanLessonXray } from "./lesson-xray";
import type { LessonPlan } from "@workspace/api-client-react";
import { readLessonTiming, type LessonTiming } from "./lesson-timing";
import type { PlanningDiagnosis } from "@/lib/planning-diagnosis";

const SHARE_VERSION = 1;
export const MAX_ENCODED_LENGTH = 100_000;
export class SharedPlanTooLargeError extends Error {
  constructor() {
    super("This plan is too large for a working share link. Copy the plan or print it to share it instead.");
    this.name = "SharedPlanTooLargeError";
  }
}

export interface SharedPlanSnapshot {
  lesson: LessonPlan;
  gradeLevel: string;
  languageSupportLevel: string;
  topic: string;
  unitProfile?: string;
  planningDiagnosis?: PlanningDiagnosis;
  lessonTiming?: LessonTiming;
  planSettings?: PlanSettings;
}

interface ShareEnvelope {
  version: number;
  plan: SharedPlanSnapshot;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function compress(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") return bytes;
  const stream = new Blob([toArrayBuffer(bytes)])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompress(
  bytes: Uint8Array,
  compressed: boolean,
): Promise<Uint8Array> {
  if (!compressed) return bytes;
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This browser cannot open compressed plan links.");
  }
  const stream = new Blob([toArrayBuffer(bytes)])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

function isPlanningDiagnosis(value: unknown): value is PlanningDiagnosis {
  if (!value || typeof value !== "object") return false;
  const diagnosis = value as Record<string, unknown>;
  return (
    typeof diagnosis.learningGoal === "string" &&
    typeof diagnosis.languageDemand === "string" &&
    typeof diagnosis.likelyBarrier === "string" &&
    typeof diagnosis.chosenScaffold === "string" &&
    isStringArray(diagnosis.selectedAlternativeIds) &&
    (diagnosis.judgmentStatus === undefined ||
      diagnosis.judgmentStatus === "supported" ||
      diagnosis.judgmentStatus === "provisional") &&
    [
      "classroomEvidence",
      "evidenceToGather",
      "studentOwnedWork",
      "fadeWhen",
      "changeOrIncreaseWhen",
    ].every(
      (field) =>
        diagnosis[field] === undefined || typeof diagnosis[field] === "string",
    )
  );
}

function isLessonPlan(value: unknown): value is LessonPlan {
  if (!value || typeof value !== "object") return false;
  const lesson = value as Record<string, unknown>;
  const stringFields = [
    "title",
    "integratedUnitGoal",
    "contentObjective",
    "languageObjective",
    "languageFunctionObjective",
    "languageFeatureObjective",
    "warmUp",
    "mainActivity",
    "speakingActivity",
    "exitTicket",
    "teacherNotes",
    "scaffoldPlan",
    "scaffoldFadingPlan",
    "formativeAssessment",
  ];

  return (
    stringFields.every((field) => typeof lesson[field] === "string") &&
    isStringArray(lesson.keyVocabulary) &&
    isStringArray(lesson.sentenceFrames) &&
    isStringArray(lesson.sourcesUsed) &&
    (lesson.studentMaterialsLanguage === undefined || lesson.studentMaterialsLanguage === "en" || lesson.studentMaterialsLanguage === "es") &&
    (lesson.scaffoldSummary === undefined ||
      typeof lesson.scaffoldSummary === "string") &&
    (lesson.instructionalReasoning === undefined ||
      isInstructionalReasoning(lesson.instructionalReasoning))
  );
}

function isInstructionalReasoning(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const reasoning = value as Record<string, unknown>;
  return (
    (reasoning.judgmentStatus === "supported" ||
      reasoning.judgmentStatus === "provisional") &&
    [
      "classroomEvidence",
      "likelyBarrier",
      "evidenceToGather",
      "studentOwnedWork",
      "fadeWhen",
      "changeOrIncreaseWhen",
    ].every((field) => typeof reasoning[field] === "string")
  );
}

function isSharedPlanSnapshot(value: unknown): value is SharedPlanSnapshot {
  if (!value || typeof value !== "object") return false;
  const plan = value as Record<string, unknown>;
  return (
    isLessonPlan(plan.lesson) &&
    typeof plan.gradeLevel === "string" &&
    (typeof plan.languageSupportLevel === "string" ||
      typeof (plan as Record<string, unknown>).widaBand === "string") &&
    typeof plan.topic === "string" &&
    (plan.unitProfile === undefined || typeof plan.unitProfile === "string") &&
    (plan.planningDiagnosis === undefined ||
      isPlanningDiagnosis(plan.planningDiagnosis))
  );
}

/**
 * Leaves out what the teacher recorded about their class: observations, the
 * barrier drawn from them, teacher notes and the check-in. The materials list
 * stays, because a colleague needs it to teach the lesson. Other generated
 * text can still echo the teacher's notes, so the share window says to check.
 */
export function withoutClassNotes(plan: SharedPlanSnapshot): SharedPlanSnapshot {
  // instructionalReasoning repeats the observations. The planning diagnosis
  // carries the parts of it that a colleague can use.
  const { instructionalReasoning, ...lesson } = plan.lesson;
  const { materials } = printMaterials(lesson.teacherNotes);
  const diagnosis = plan.planningDiagnosis;
  const { checkIn: _checkIn, ...planSettings } = settingsForPlan(plan);
  return {
    ...plan,
    lesson: {
      ...lesson,
      teacherNotes: materials ? `Materials:${/^[•*-]/.test(materials) ? "\n" : " "}${materials}` : "",
    },
    planningDiagnosis: diagnosis && {
      ...diagnosis,
      likelyBarrier: "",
      classroomEvidence: undefined,
      judgmentStatus: undefined,
    },
    planSettings,
  };
}

export function hasClassNotes(plan: SharedPlanSnapshot): boolean {
  return Boolean(
    printMaterials(plan.lesson.teacherNotes).notes.trim() ||
      plan.planningDiagnosis?.classroomEvidence?.trim() ||
      plan.planningDiagnosis?.likelyBarrier.trim() ||
      settingsForPlan(plan).checkIn,
  );
}

/** The exact snapshot a share carries: only plan fields, never account details. */
export function prepareSharedPlan(plan: SharedPlanSnapshot): SharedPlanSnapshot {
  return {
    lesson: cleanLessonXray(plan.lesson),
    gradeLevel: plan.gradeLevel,
    languageSupportLevel: plan.languageSupportLevel,
    topic: plan.topic,
    unitProfile: plan.unitProfile ?? undefined,
    planningDiagnosis: plan.planningDiagnosis,
    lessonTiming: readLessonTiming(plan.lessonTiming, plan.lesson),
    planSettings: settingsForPlan(plan),
  };
}

/** Validates and normalizes a snapshot from an old link or the share service. */
export function readSharedPlan(value: unknown): SharedPlanSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as SharedPlanSnapshot;
  // Account responses may represent an absent unit profile as null.
  // Normalize it for both historical links and the optional frontend field.
  const plan = {
    ...raw,
    unitProfile: raw.unitProfile ?? undefined,
    ...(raw.planSettings !== undefined ? { planSettings: readPlanSettings(raw.planSettings, raw.lesson) } : {}),
    lessonTiming: readLessonTiming(raw.lessonTiming, raw.lesson),
  };
  return isSharedPlanSnapshot(plan) ? { ...plan, lesson: cleanLessonXray(plan.lesson) } : null;
}

/**
 * Builds an old-style link that carries the plan inside the URL. New shares use
 * stored, expiring links (see shared-links.ts); this stays for tests and for
 * reading links made before that change.
 */
export async function encodeSharedPlan(
  plan: SharedPlanSnapshot,
): Promise<string> {
  const envelope: ShareEnvelope = {
    version: SHARE_VERSION,
    plan: prepareSharedPlan(plan),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(envelope));
  const compressed = typeof CompressionStream !== "undefined";
  const encoded = bytesToBase64Url(await compress(bytes));
  const result = `${compressed ? "g" : "u"}.${encoded}`;
  if (result.length > MAX_ENCODED_LENGTH) throw new SharedPlanTooLargeError();
  return result;
}

export async function decodeSharedPlan(
  encoded: string,
): Promise<SharedPlanSnapshot | null> {
  if (!encoded || encoded.length > MAX_ENCODED_LENGTH) return null;

  try {
    const separator = encoded.indexOf(".");
    if (separator < 1) return null;
    const mode = encoded.slice(0, separator);
    if (mode !== "g" && mode !== "u") return null;

    const bytes = base64UrlToBytes(encoded.slice(separator + 1));
    const decoded = await decompress(bytes, mode === "g");
    const envelope = JSON.parse(
      new TextDecoder().decode(decoded),
    ) as Partial<ShareEnvelope>;

    if (envelope.version !== SHARE_VERSION) return null;
    return readSharedPlan(envelope.plan);
  } catch {
    return null;
  }
}
