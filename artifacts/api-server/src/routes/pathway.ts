import { Router, type IRouter, type Request, type Response } from "express";
import {
  AskPathwayQuestionsBody,
  DraftPathwayBody,
  GetPathwayAllowanceBody,
} from "@workspace/api-zod";
import { authenticate, type Actor } from "../lib/auth";
import { beta } from "../config/beta";
import { MODELS, MAX_TOKENS } from "../config/models";
import {
  callOpenAIForJSON,
  promptInputBound,
  promptLimitFor,
} from "../services/openai.service";
import { pathwayAllowance } from "../lib/usage-store";
import {
  createPathwaySession,
  pathwayRetryGroup,
  MAX_DRAFT_ATTEMPTS,
} from "../lib/pathway-session";
import {
  pathwayQuestionsModelSchema,
  pathwayDraftModelSchema,
} from "../services/pathway-model-schema";
import {
  buildPathwayDraftPrompt,
  buildPathwayQuestionsPrompt,
  CURRICULUM_BYTES_MAX,
  validatePathwayDraft,
  validatePathwayQuestions,
} from "../services/pathway-draft";
import {
  generationErrorCode,
  sendGenerationError,
} from "../lib/generation-error";
import { logUsage } from "../lib/usage-logger";
import { checkPlanningScope } from "../lib/scope-guard";

const router: IRouter = Router();

type Feature = "pathway-questions" | "pathway-draft";

/** Shared checks for both steps. Returns the parsed body, or undefined after replying. */
async function admit<
  T extends {
    curriculumText: string;
    gradeLevel: string;
    weeks: number;
    title?: string;
    classProfile?: string;
    answers?: { question: string; answer: string }[];
  },
>(
  req: Request,
  res: Response,
  feature: Feature,
  parse: (body: unknown) => { success: true; data: T } | { success: false },
): Promise<{ actor: Actor; input: T; requestKey: string } | undefined> {
  // Drafting a unit needs Google sign-in, as account saving does.
  const actor = await authenticate(req, { requireAccount: true });
  const parsed = parse({
    ...req.body,
    accessCode:
      actor.admin || !beta.requireAccessCode ? "public" : req.body?.accessCode,
  });
  const requestKey = req.get("Idempotency-Key") ?? "";
  if (!parsed.success || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestKey)) {
    logUsage({
      feature,
      event: "blocked",
      actor: actor.id,
      reason: "validation",
    });
    res.status(400).json({
      error:
        "Check your curriculum text (up to 24,000 characters), grade and weeks, then try again.",
    });
    return;
  }
  const input = parsed.data;
  if (
    !input.curriculumText.trim() ||
    !/^Grade (?:[1-9]|1[0-2])$/.test(input.gradeLevel) ||
    !Number.isInteger(input.weeks)
  ) {
    res
      .status(400)
      .json({ error: "Add your curriculum text and grade first." });
    return;
  }
  if (Buffer.byteLength(input.curriculumText, "utf8") > CURRICULUM_BYTES_MAX) {
    res.status(400).json({
      error:
        "This curriculum text is too long to read at once. Keep the parts about this unit and try again.",
    });
    return;
  }
  // Teacher-authored setup and answers get the same private-information and
  // decision checks as lesson notes. Curriculum text
  // does not: curricula legitimately talk about "classifying" and "placement".
  const scope = checkPlanningScope(
    [
      input.title ?? "",
      input.classProfile ?? "",
      ...(input.answers ?? []).flatMap((a) => [a.question, a.answer]),
    ].join("\n"),
  );
  if (!scope.allowed) {
    res.status(400).json({ error: scope.message, code: "off_topic" });
    return;
  }
  // Check the *whole* prompt before reserving a paid call. Questions leave room
  // for all five allowed answers, so an accepted source can complete step two.
  const budget =
    feature === "pathway-questions"
      ? buildPathwayDraftPrompt({
          ...input,
          answers: Array.from({ length: 5 }, () => ({
            question: "漢".repeat(300),
            answer: "漢".repeat(400),
          })),
        })
      : buildPathwayDraftPrompt({ ...input, answers: input.answers ?? [] });
  if (
    promptInputBound(
      budget.systemPrompt,
      budget.userPrompt,
      pathwayDraftModelSchema(input.weeks),
    ) > promptLimitFor(feature)
  ) {
    res
      .status(400)
      .json({
        error:
          "This unit leaves too little room for your answers. Shorten the curriculum text or class description and try again.",
        code: "prompt_too_large",
      });
    return;
  }
  return { actor, input, requestKey };
}

router.post("/pathway/allowance", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const actor = await authenticate(req, { requireAccount: true });
    if (!GetPathwayAllowanceBody.safeParse(req.body).success) {
      res.status(400).json({ error: "Check your request." });
      return;
    }
    res.json(await pathwayAllowance(actor));
  } catch (error) {
    sendGenerationError(res, error);
  }
});

function fail(
  req: Request,
  res: Response,
  feature: Feature,
  actor: Actor | undefined,
  error: unknown,
) {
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
    const admitted = await admit(req, res, "pathway-questions", (b) =>
      AskPathwayQuestionsBody.safeParse(b),
    );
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
      minimumRemaining: 2,
      outputSchema: pathwayQuestionsModelSchema,
    });
    res.json({
      ...result,
      draftSession: createPathwaySession(input, actor),
      maxDraftAttempts: MAX_DRAFT_ATTEMPTS,
    });
  } catch (error) {
    fail(req, res, "pathway-questions", actor, error);
  }
});

router.post("/pathway/draft", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let actor: Actor | undefined;
  try {
    const admitted = await admit(req, res, "pathway-draft", (b) =>
      DraftPathwayBody.safeParse(b),
    );
    if (!admitted) return;
    actor = admitted.actor;
    const { input } = admitted;
    const retryGroup = pathwayRetryGroup(input.draftSession, input, actor);
    if (!retryGroup) {
      res
        .status(400)
        .json({
          error:
            "This unfinished session has expired or its unit text changed. Start from the questions again. Your answers are still on this page.",
          code: "invalid_session",
        });
      return;
    }
    const result = await callOpenAIForJSON({
      ...buildPathwayDraftPrompt(input),
      actor,
      ip: req.ip ?? "unknown",
      requestKey: admitted.requestKey,
      feature: "pathway-draft",
      model: MODELS.PATHWAY_DRAFT,
      maxTokens: MAX_TOKENS.PATHWAY_DRAFT,
      validate: (value) => validatePathwayDraft(value, input),
      retryGroup: { hash: retryGroup, limit: MAX_DRAFT_ATTEMPTS },
      outputSchema: pathwayDraftModelSchema(input.weeks),
    });
    res.json(result);
  } catch (error) {
    fail(req, res, "pathway-draft", actor, error);
  }
});

export default router;
