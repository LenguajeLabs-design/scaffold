import { Router, type IRouter } from "express";
import { GenerateLessonPlanBody, GenerateLessonPlanResponse } from "@workspace/api-zod";
import { MODELS, MAX_TOKENS } from "../config/models";
import { callOpenAIForJSON, GenerationServiceError } from "../services/openai.service";
import { buildLessonPlanPrompt } from "../services/prompts";
import { authenticate, privateHash, type Actor } from "../lib/auth";
import { generationErrorCode, sendGenerationError } from "../lib/generation-error";
import { logUsage } from "../lib/usage-logger";
import { logFunnel } from "../lib/funnel-logger";
import { checkPlanningScope } from "../lib/scope-guard";
import { beta } from "../config/beta";

const router: IRouter = Router();
router.post("/lesson-plan/generate", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let actor: Actor | undefined;
  try {
    actor = await authenticate(req);
    const parsed = GenerateLessonPlanBody.safeParse({
      ...req.body,
      accessCode:
        actor.admin || !beta.requireAccessCode ? "public" : req.body?.accessCode,
    });
    const requestKey = req.get("Idempotency-Key") ?? "";
    if (!parsed.success || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestKey)) {
      logUsage({ feature: "lesson-plan", event: "blocked", reason: "validation" });
      res.status(400).json({ error: "Invalid request. Please refresh and try again." });
      return;
    }
    const input = parsed.data;
    if (
      !input.notes.trim() ||
      input.notes.length > 2000 ||
      (input.sourceMaterial?.length ?? 0) > 8000 ||
      !input.topic.trim() ||
      input.topic.length > 200
    ) {
      res.status(400).json({
        error:
          "Please keep your classroom description within 2,000 characters, pasted lesson material within 8,000 characters, and any topic within 200 characters.",
      });
      return;
    }
    const scope = checkPlanningScope(
      `${input.topic}\n${input.notes}\n${input.sourceMaterial ?? ""}`,
    );
    if (!scope.allowed) {
      logFunnel("off_topic_redirected", "planner", scope.reason);
      res.status(400).json({ error: scope.message, code: "off_topic" });
      return;
    }
    const prompts = buildLessonPlanPrompt(input);
    const result = await callOpenAIForJSON({
      validate(value) {
        const parsed = GenerateLessonPlanResponse.safeParse(value);
        if (!parsed.success) throw new GenerationServiceError("invalid_output");
        return parsed.data;
      }, ...prompts, actor, ip: req.ip ?? "unknown", requestKey,
      feature: "lesson-plan", model: MODELS.LESSON_PLAN, maxTokens: MAX_TOKENS.LESSON_PLAN });
    res.json(result);
  } catch (error) {
    logUsage({ feature: "lesson-plan", event: "blocked", actor: actor?.id,
      traffic: actor ? actor.admin ? "admin_test" : "beta" : undefined,
      reason: generationErrorCode(error), connection: privateHash("ip", req.ip ?? "unknown"),
      trustedProxyHops: Number(req.app.get("trust proxy")),
      edgeClientIpMatches: req.get("cf-connecting-ip") ? req.ip === req.get("cf-connecting-ip") : undefined,
      forwardedForHops: (req.get("x-forwarded-for") ?? "").split(",").filter(Boolean).length });
    sendGenerationError(res, error);
  }
});
export default router;
