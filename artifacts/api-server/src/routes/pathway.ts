import { Router, type IRouter, type Request, type Response } from "express";
import { AskPathwayQuestionsBody, DraftPathwayBody } from "@workspace/api-zod";
import { authenticate, type Actor } from "../lib/auth";
import { beta } from "../config/beta";
import { MODELS, MAX_TOKENS } from "../config/models";
import { callOpenAIForJSON } from "../services/openai.service";
import {
  buildPathwayDraftPrompt,
  buildPathwayQuestionsPrompt,
  CURRICULUM_BYTES_MAX,
  validatePathwayDraft,
  validatePathwayQuestions,
} from "../services/pathway-draft";
import { generationErrorCode, sendGenerationError } from "../lib/generation-error";
import { logUsage } from "../lib/usage-logger";
import { checkPlanningScope } from "../lib/scope-guard";

const router: IRouter = Router();

type Feature = "pathway-questions" | "pathway-draft";

/** Shared checks for both steps. Returns the parsed body, or undefined after replying. */
async function admit<T extends { curriculumText: string; gradeLevel: string; classProfile?: string }>(
  req: Request,
  res: Response,
  feature: Feature,
  parse: (body: unknown) => { success: true; data: T } | { success: false },
): Promise<{ actor: Actor; input: T; requestKey: string } | undefined> {
  // Drafting a unit needs Google sign-in, as account saving does.
  const actor = await authenticate(req, { requireAccount: true });
  const parsed = parse({
    ...req.body,
    accessCode: actor.admin || !beta.requireAccessCode ? "public" : req.body?.accessCode,
  });
  const requestKey = req.get("Idempotency-Key") ?? "";
  if (!parsed.success || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestKey)) {
    logUsage({ feature, event: "blocked", actor: actor.id, reason: "validation" });
    res.status(400).json({
      error: "Check your curriculum text (up to 24,000 characters), grade and weeks, then try again.",
    });
    return;
  }
  const input = parsed.data;
  if (!input.curriculumText.trim() || !input.gradeLevel.trim()) {
    res.status(400).json({ error: "Add your curriculum text and grade first." });
    return;
  }
  if (Buffer.byteLength(input.curriculumText, "utf8") > CURRICULUM_BYTES_MAX) {
    res.status(400).json({
      error: "This curriculum text is too long to read at once. Keep the parts about this unit and try again.",
    });
    return;
  }
  // The class profile is the teacher's own description of the class, so it gets the
  // same private-information and decision checks as lesson notes. Curriculum text
  // does not: curricula legitimately talk about "classifying" and "placement".
  const scope = checkPlanningScope(input.classProfile ?? "");
  if (!scope.allowed) {
    res.status(400).json({ error: scope.message, code: "off_topic" });
    return;
  }
  return { actor, input, requestKey };
}

function fail(req: Request, res: Response, feature: Feature, actor: Actor | undefined, error: unknown) {
  logUsage({
    feature,
    event: "blocked",
    actor: actor?.id,
    traffic: actor ? (actor.admin ? "admin_test" : "beta") : undefined,
    reason: generationErrorCode(error),
  });
  sendGenerationError(res, error);
}

router.post("/pathway/questions", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let actor: Actor | undefined;
  try {
    const admitted = await admit(req, res, "pathway-questions", (b) => AskPathwayQuestionsBody.safeParse(b));
    if (!admitted) return;
    actor = admitted.actor;
    const { input } = admitted;
    const result = await callOpenAIForJSON({
      ...buildPathwayQuestionsPrompt(input),
      actor,
      ip: req.ip ?? "unknown",
      requestKey: admitted.requestKey,
      feature: "pathway-questions",
      model: MODELS.PATHWAY_QUESTIONS,
      maxTokens: MAX_TOKENS.PATHWAY_QUESTIONS,
      validate: (value) => validatePathwayQuestions(value, input),
    });
    res.json(result);
  } catch (error) {
    fail(req, res, "pathway-questions", actor, error);
  }
});

router.post("/pathway/draft", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let actor: Actor | undefined;
  try {
    const admitted = await admit(req, res, "pathway-draft", (b) => DraftPathwayBody.safeParse(b));
    if (!admitted) return;
    actor = admitted.actor;
    const { input } = admitted;
    const result = await callOpenAIForJSON({
      ...buildPathwayDraftPrompt(input),
      actor,
      ip: req.ip ?? "unknown",
      requestKey: admitted.requestKey,
      feature: "pathway-draft",
      model: MODELS.PATHWAY_DRAFT,
      maxTokens: MAX_TOKENS.PATHWAY_DRAFT,
      validate: (value) => validatePathwayDraft(value, input),
    });
    res.json(result);
  } catch (error) {
    fail(req, res, "pathway-draft", actor, error);
  }
});

export default router;
