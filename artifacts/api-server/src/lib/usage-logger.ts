import { logger } from "./logger";
export type FeatureKey = "lesson-plan" | "classroom-copilot" | "home-language" | "pathway-questions" | "pathway-draft";
export function logUsage(event: {
  event: "reserved" | "completed" | "failed" | "blocked";
  feature: FeatureKey | "access";
  traffic?: "admin_test" | "beta";
  actor?: string;
  connection?: string;
  providerStatus?: number;
  trustedProxyHops?: number;
  forwardedForHops?: number;
  edgeClientIpMatches?: boolean;
  requestId?: string;
  reason?: string;
  detail?: string;
  model?: string;
  reservedTokens?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}): void {
  logger.info({ type: "usage", ...event }, "usage event");
}
