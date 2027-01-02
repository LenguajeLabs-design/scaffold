import { openai } from "@workspace/integrations-openai-ai-server";
import { API_TIMEOUT_MS } from "../config/beta";
import { privateHash, type Actor } from "../lib/auth";
import { reserve, finish } from "../lib/usage-store";
import { logUsage, type FeatureKey } from "../lib/usage-logger";

export class GenerationServiceError extends Error {
  constructor(
    public readonly reason: "provider_unavailable" | "invalid_output",
    public readonly providerStatus?: number,
    /** A fixed code for the logs. Never lesson text or model output. */
    public readonly detail?: string,
  ) {
    super(reason);
  }
}

export interface OpenAICallOptions<T> {
  model: string;
  maxTokens: number;
  systemPrompt: string;
  userPrompt: string;
  actor: Actor;
  ip: string;
  requestKey: string;
  feature: FeatureKey;
  validate: (value: unknown) => T;
  minimumRemaining?: number;
  retryGroup?: { hash: string; limit: number };
  outputSchema?: { name: string; schema: Record<string, unknown> };
}
export function promptInputBound(systemPrompt: string, userPrompt: string, outputSchema?: unknown): number {
  return Buffer.byteLength(systemPrompt + userPrompt + (outputSchema ? JSON.stringify(outputSchema) : ""), "utf8") + 1024;
}
export function promptLimitFor(feature: FeatureKey): number {
  return feature === "pathway-questions" || feature === "pathway-draft" ? 60_000 : 40_000;
}
export async function callOpenAIForJSON<T>(options: OpenAICallOptions<T>): Promise<T> {
  const { model, maxTokens, systemPrompt, userPrompt, actor, feature } = options;
  // UTF-8 bytes conservatively bound text tokens; add allowance for message framing.
  const inputBound = promptInputBound(systemPrompt, userPrompt, options.outputSchema);
  if (inputBound > promptLimitFor(feature) || maxTokens > 8192) throw new Error("Prompt budget exceeded");
  const reservedTokens = inputBound + maxTokens;
  const fingerprintParts: unknown[] = [feature, model, systemPrompt, userPrompt];
  if (options.outputSchema) fingerprintParts.push(options.outputSchema);
  const fingerprint = privateHash("prompt", JSON.stringify(fingerprintParts));
  const requestId = await reserve(actor, privateHash("ip", options.ip), privateHash("key", options.requestKey), fingerprint, reservedTokens, {
    minimumRemaining: options.minimumRemaining, retryGroup: options.retryGroup,
  });
  const event = { feature, actor: actor.id, traffic: actor.admin ? "admin_test" as const : "beta" as const, requestId, model, connection: privateHash("ip", options.ip) };
  logUsage({ ...event, event: "reserved", reservedTokens });
  let usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | undefined;
  let outcome: "completed" | "failed" = "failed";
  let failure: unknown;
  try {
    let completion;
    try {
      completion = await openai.chat.completions.create({
        model,
        max_completion_tokens: maxTokens,
        response_format: options.outputSchema ? { type: "json_schema", json_schema: { ...options.outputSchema, strict: true } } : { type: "json_object" },
        store: false,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }, { maxRetries: 0, timeout: API_TIMEOUT_MS });
    } catch (error) {
      const providerStatus =
        typeof error === "object" && error !== null && "status" in error &&
        typeof error.status === "number"
          ? error.status
          : undefined;
      throw new GenerationServiceError("provider_unavailable", providerStatus);
    }
    usage = completion.usage ?? undefined;
    const raw = completion.choices[0]?.message?.content;
    const cutOff = completion.choices[0]?.finish_reason === "length";
    if (!raw)
      throw new GenerationServiceError("invalid_output", undefined, cutOff ? "cut_off" : "empty");
    let result: T;
    try {
      result = options.validate(JSON.parse(raw));
    } catch (error) {
      throw new GenerationServiceError(
        "invalid_output",
        undefined,
        error instanceof GenerationServiceError && error.detail
          ? error.detail
          : cutOff ? "cut_off" : error instanceof SyntaxError ? "not_json" : "rejected",
      );
    }
    // Finalization is part of success. A DB outage must not turn a later failure
    // into a charge against the teacher; the durable spend reservation stays.
    await finish(requestId, "completed", usage);
    outcome = "completed";
    return result;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    // Never log prompts, output, email, IP, access codes, or provider error bodies.
    // Aggregate token counts are retained for cost monitoring.
    logUsage({ ...event, event: outcome,
      reason: outcome === "failed" ? failure instanceof GenerationServiceError ? failure.reason : "generation_unavailable" : undefined,
      providerStatus: failure instanceof GenerationServiceError ? failure.providerStatus : undefined,
      detail: failure instanceof GenerationServiceError ? failure.detail : undefined,
      inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens, totalTokens: usage?.total_tokens });
    try { if (outcome === "failed") await finish(requestId, "failed", usage); }
    catch { logUsage({ ...event, event: "failed", reason: "usage_finalize_unavailable" }); }
  }
}
