import { Router, type IRouter } from "express";
import { GenerateClassroomSupportBody, GenerateClassroomSupportResponse } from "@workspace/api-zod";
import { MODELS, MAX_TOKENS } from "../config/models";
import { callOpenAIForJSON, GenerationServiceError } from "../services/openai.service";
import { buildClassroomSupportPrompt } from "../services/prompts";
import { authenticate, privateHash, type Actor } from "../lib/auth";
import { generationErrorCode, sendGenerationError } from "../lib/generation-error";
import { logUsage } from "../lib/usage-logger";
import { beta } from "../config/beta";
import { logFunnel } from "../lib/funnel-logger";
import { checkPlanningScope } from "../lib/scope-guard";

const router: IRouter = Router();
router.post("/classroom-copilot/generate", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let actor: Actor | undefined;
  try {
    actor = await authenticate(req);
    const parsed = GenerateClassroomSupportBody.safeParse({
      ...req.body,
      accessCode:
        actor.admin || !beta.requireAccessCode ? "public" : req.body?.accessCode,
    });
    const requestKey = req.get("Idempotency-Key") ?? "";
    if (!parsed.success || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestKey)) {
      logUsage({ feature: "classroom-copilot", event: "blocked", reason: "validation" });
      res.status(400).json({ error: "Invalid request. Please refresh and try again." });
      return;
    }
    const input = parsed.data;
    if (!input.need.trim() || input.need.length > 2000) {
      res.status(400).json({ error: "Please keep your description within 2,000 characters." });
      return;
    }
    const scope = checkPlanningScope(input.need);
    if (!scope.allowed) {
      logFunnel("off_topic_redirected", "copilot", scope.reason);
      res.status(400).json({ error: scope.message, code: "off_topic" });
      return;
    }
    const prompts = buildClassroomSupportPrompt(input);
    const result = await callOpenAIForJSON({
      validate(value) {
        const parsed = GenerateClassroomSupportResponse.safeParse(value);
        if (!parsed.success) throw new GenerationServiceError("invalid_output");
        return parsed.data;
      }, ...prompts, actor, ip: req.ip ?? "unknown", requestKey,
      feature: "classroom-copilot", model: MODELS.CLASSROOM_COPILOT, maxTokens: MAX_TOKENS.CLASSROOM_COPILOT });
    res.json(result);
  } catch (error) {
    logUsage({ feature: "classroom-copilot", event: "blocked", actor: actor?.id,
      traffic: actor ? actor.admin ? "admin_test" : "beta" : undefined,
      reason: generationErrorCode(error), connection: privateHash("ip", req.ip ?? "unknown"),
      trustedProxyHops: Number(req.app.get("trust proxy")),
      edgeClientIpMatches: req.get("cf-connecting-ip") ? req.ip === req.get("cf-connecting-ip") : undefined,
      forwardedForHops: (req.get("x-forwarded-for") ?? "").split(",").filter(Boolean).length });
    sendGenerationError(res, error);
  }
});
export default router;
