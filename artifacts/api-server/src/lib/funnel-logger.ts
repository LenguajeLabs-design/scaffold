import { logger } from "./logger";

export const FUNNEL_EVENTS = [
  "landing_cta_clicked",
  "sample_opened",
  "sample_use_with_lesson_clicked",
  "planner_started",
  "first_useful_move_visible",
  "support_copied",
  "support_adapted",
  "plan_saved",
  "return_visit",
  "off_topic_redirected",
  "lesson_generated",
  "feedback_invitation_viewed",
  "feedback_survey_clicked",
  "mentor_text_link_clicked",
  "welcome_back_viewed",
  "welcome_back_answered",
  "first_plan_created",
  "plan_in_new_week",
  "first_print_opened",
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];
export type FunnelSurface =
  | "landing"
  | "planner"
  | "copilot"
  | "lesson_plan_card"
  | "footer";
export type FunnelCampaign = Partial<
  Record<"utm_source" | "utm_medium" | "utm_campaign", string>
>;

export function sanitizeCampaign(value: unknown): FunnelCampaign {
  const clean: FunnelCampaign = {};
  if (!value || typeof value !== "object") return clean;
  for (const key of ["utm_source", "utm_medium", "utm_campaign"] as const) {
    const entry = (value as Record<string, unknown>)[key];
    if (
      typeof entry === "string" &&
      /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(entry)
    ) {
      clean[key] = entry;
    }
  }
  return clean;
}
export type FunnelReason =
  | "unrelated_request"
  | "prohibited_decision"
  | "private_information";

export function logFunnel(
  event: FunnelEvent,
  surface: FunnelSurface,
  reason?: FunnelReason,
  campaign?: FunnelCampaign,
  timing?: { durationMs: number; printTarget: "teacher" | "student" },
): void {
  const cleanCampaign = sanitizeCampaign(campaign);
  logger.info(
    {
      type: "funnel",
      event,
      surface,
      ...(timing
        ? { durationMs: timing.durationMs, printTarget: timing.printTarget }
        : {}),
      ...(reason ? { reason } : {}),
      ...(Object.keys(cleanCampaign).length ? { campaign: cleanCampaign } : {}),
    },
    "funnel event",
  );
}
