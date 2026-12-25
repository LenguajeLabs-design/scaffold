import { pool } from "@workspace/db";
import type { FunnelEvent } from "./funnel-logger";
import { logger } from "./logger";

/** Weekly totals only: no plan, account, browser, network or class details. */
export const WEEKLY_EVENTS = [
  "first_plan_created",
  "plan_in_new_week",
  "welcome_back_viewed",
  "welcome_back_answered",
] as const satisfies readonly FunnelEvent[];
type WeeklyEvent = (typeof WEEKLY_EVENTS)[number];

export interface WeeklyReturn {
  week: string;
  firstPlans: number;
  returningPlanners: number;
  welcomeBackViews: number;
  welcomeBackAnswers: number;
}

const THIS_WEEK = "date_trunc('week', now() AT TIME ZONE 'UTC')::date";

export async function initializeWeeklyCounts(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scaffold_weekly_counts (
      week date NOT NULL,
      event text NOT NULL,
      total integer NOT NULL DEFAULT 0,
      PRIMARY KEY (week, event)
    );
  `);
}

/** Adds one to this week's total. Counting must never interrupt planning. */
export async function countWeeklyEvent(event: FunnelEvent): Promise<void> {
  if (!WEEKLY_EVENTS.includes(event as WeeklyEvent)) return;
  try {
    await pool.query(
      `INSERT INTO scaffold_weekly_counts(week, event, total) VALUES (${THIS_WEEK}, $1, 1)
       ON CONFLICT (week, event) DO UPDATE SET total = scaffold_weekly_counts.total + 1`,
      [event],
    );
  } catch (err) {
    logger.warn(
      { type: "weekly_count", err: err instanceof Error ? err.message : "unknown" },
      "weekly count failed",
    );
  }
}

/** The last eight weeks, newest first. Weeks start on Monday (UTC). */
export async function listWeeklyReturns(): Promise<WeeklyReturn[]> {
  const { rows } = await pool.query<WeeklyReturn>(`
    SELECT to_char(week, 'YYYY-MM-DD') AS week,
      COALESCE(SUM(total) FILTER (WHERE event = 'first_plan_created'), 0)::int AS "firstPlans",
      COALESCE(SUM(total) FILTER (WHERE event = 'plan_in_new_week'), 0)::int AS "returningPlanners",
      COALESCE(SUM(total) FILTER (WHERE event = 'welcome_back_viewed'), 0)::int AS "welcomeBackViews",
      COALESCE(SUM(total) FILTER (WHERE event = 'welcome_back_answered'), 0)::int AS "welcomeBackAnswers"
    FROM scaffold_weekly_counts
    WHERE week > ${THIS_WEEK} - 56
    GROUP BY scaffold_weekly_counts.week
    ORDER BY scaffold_weekly_counts.week DESC
  `);
  return rows;
}
