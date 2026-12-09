import type { Response } from "express";
import { AccessError } from "./auth";
import { UsageLimit } from "./usage-store";
import { GenerationServiceError } from "../services/openai.service";

export function generationErrorCode(error: unknown): string {
  if (error instanceof UsageLimit) return error.reason;
  if (error instanceof AccessError) return "auth";
  if (error instanceof GenerationServiceError) {
    if (error.providerStatus === 401 || error.providerStatus === 403) return "provider_credentials";
    if (error.providerStatus === 429) return "provider_capacity";
    return error.reason === "invalid_output" ? "invalid_model_output" : "provider_unavailable";
  }
  return "generation_unavailable";
}
export function sendGenerationError(res: Response, error: unknown): void {
  const code = generationErrorCode(error);
  if (error instanceof UsageLimit) {
    res.set("Retry-After", String(error.retryAfter));
    res.status(error.status).json({ error: error.message, code });
    return;
  }
  if (error instanceof AccessError) {
    res.status(401).json({ error: error.message, code });
    return;
  }
  const messages: Record<string, string> = {
    provider_credentials: "Scaffold’s AI service needs attention. Please contact Federico at hello@federicoorozco.co before trying again.",
    provider_capacity: "Scaffold’s AI provider is temporarily at capacity. Please try again later.",
    invalid_model_output: "Scaffold received an incomplete response. Please wait 30 seconds and try again.",
    provider_unavailable: "Scaffold’s AI service is temporarily unavailable. Please wait 30 seconds and try again.",
    generation_unavailable: "Scaffold couldn’t complete this generation. Please wait 30 seconds and try again. If this continues, contact Federico at hello@federicoorozco.co.",
  };
  res.status(503).json({ error: `${messages[code]} This failed generation does not use your personal allowance.`, code });
}
