import { resolveApiUrl } from "./api-base-url";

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
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];
export type FunnelSurface =
  | "landing"
  | "planner"
  | "copilot"
  | "lesson_plan_card"
  | "footer";

const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
const CAMPAIGN_STORAGE_KEY = "scaffold-campaign-v1";
type Campaign = Partial<Record<(typeof CAMPAIGN_KEYS)[number], string>>;
let campaign: Campaign = {};

function sanitizeCampaign(value: unknown): Campaign {
  const clean: Campaign = {};
  if (!value || typeof value !== "object") return clean;
  for (const key of CAMPAIGN_KEYS) {
    const entry = (value as Record<string, unknown>)[key];
    // Campaign slugs only: no free text, URLs, emails, or arbitrary query fields.
    if (
      typeof entry === "string" &&
      /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(entry)
    ) {
      clean[key] = entry;
    }
  }
  return clean;
}

export function captureCampaignAttribution(): void {
  try {
    campaign = sanitizeCampaign(
      JSON.parse(sessionStorage.getItem(CAMPAIGN_STORAGE_KEY) ?? "null"),
    );
  } catch {
    // Keep in-memory attribution when browser storage is unavailable.
  }
  const params = new URLSearchParams(window.location.search);
  if (!CAMPAIGN_KEYS.some((key) => params.has(key))) return;
  campaign = sanitizeCampaign(
    Object.fromEntries(CAMPAIGN_KEYS.map((key) => [key, params.get(key)])),
  );
  try {
    sessionStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(campaign));
  } catch {
    // Attribution lasts only for this page when storage is unavailable.
  }
}

// Only controlled events, UI surfaces, and bounded campaign slugs are sent.
// Never pass teacher notes, student information, identities, or lesson text.
export function trackFunnelEvent(
  event: FunnelEvent,
  surface: FunnelSurface,
): void {
  void fetch(resolveApiUrl("/api/events"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event,
      surface,
      ...(Object.keys(campaign).length ? { campaign } : {}),
    }),
    keepalive: true,
  }).catch(() => {
    // Analytics must never interrupt planning.
  });
}
