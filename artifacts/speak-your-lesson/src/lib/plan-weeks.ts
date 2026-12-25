import { trackFunnelEvent } from "./analytics";
import { localPlanningDate } from "./plan-settings";

const LAST_PLAN_WEEK_KEY = "scaffold-last-plan-week-v1";

/** The Monday of a date's week in the teacher's own time zone. */
export function planningWeek(date: Date): string {
  const monday = new Date(date);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localPlanningDate(monday);
}

/**
 * Counts whether teachers come back in a later week. The comparison happens in
 * this browser; only the event name is sent, never the week, a plan or an ID.
 */
export function trackPlanWeek(
  earlierPlans: readonly { savedAt: string }[],
  now = new Date(),
): void {
  try {
    const thisWeek = planningWeek(now);
    const newest = earlierPlans[0] && new Date(earlierPlans[0].savedAt);
    const lastWeek =
      localStorage.getItem(LAST_PLAN_WEEK_KEY) ??
      (newest && !Number.isNaN(newest.getTime())
        ? planningWeek(newest)
        : undefined);
    localStorage.setItem(LAST_PLAN_WEEK_KEY, thisWeek);
    if (!lastWeek) trackFunnelEvent("first_plan_created", "planner");
    else if (lastWeek < thisWeek)
      trackFunnelEvent("plan_in_new_week", "planner");
  } catch {
    // Without browser storage we can't tell, so nothing is counted.
  }
}
