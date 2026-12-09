import { Router, type IRouter } from "express";
import { GenerateHomeLanguageBridgeBody } from "@workspace/api-zod";
import { authenticate, type Actor } from "../lib/auth";
import { beta } from "../config/beta";
import { MODELS, MAX_TOKENS } from "../config/models";
import { callOpenAIForJSON } from "../services/openai.service";
import {
  buildHomeLanguagePrompt,
  validateHomeLanguageBridge,
} from "../services/home-language";
import {
  generationErrorCode,
  sendGenerationError,
} from "../lib/generation-error";
import { logUsage } from "../lib/usage-logger";

const router: IRouter = Router();
router.post("/home-language/generate", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let actor: Actor | undefined;
  try {
    actor = await authenticate(req);
    const parsed = GenerateHomeLanguageBridgeBody.safeParse({
      ...req.body,
      accessCode:
        actor.admin || !beta.requireAccessCode
          ? "public"
          : req.body?.accessCode,
    });
    const requestKey = req.get("Idempotency-Key") ?? "";
    if (!parsed.success || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestKey)) {
      res
        .status(400)
        .json({
          error:
            "Choose up to three languages and include the lesson goal and key words.",
        });
      return;
    }
    const input = parsed.data;
    if (
      !input.lessonGoal.trim() ||
      input.keyVocabulary.some((word) => !word.trim()) ||
      input.languages.some(
        (language) =>
          !/^[\p{L}\p{M}][\p{L}\p{M} .()'-]{0,39}$/u.test(language.trim()),
      ) ||
      new Set(input.languages.map((language) => language.trim().toLowerCase()))
        .size !== input.languages.length
    ) {
      res
        .status(400)
        .json({ error: "Use language names only, with no student details." });
      return;
    }
    const result = await callOpenAIForJSON({
      ...buildHomeLanguagePrompt(input),
      actor,
      ip: req.ip ?? "unknown",
      requestKey,
      feature: "home-language",
      model: MODELS.HOME_LANGUAGE,
      maxTokens: MAX_TOKENS.HOME_LANGUAGE,
      validate: (value) => validateHomeLanguageBridge(value, input),
    });
    res.json(result);
  } catch (error) {
    logUsage({
      feature: "home-language",
      event: "blocked",
      actor: actor?.id,
      reason: generationErrorCode(error),
    });
    sendGenerationError(res, error);
  }
});
export default router;
