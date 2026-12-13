import { pool } from "@workspace/db";
import { logger } from "./logger";
import { pruneExpiredShares } from "./share-store";

/**
 * How long Scaffold keeps server-side records. The privacy page states the same
 * numbers; change both together.
 */
export const RETENTION = {
  /** Detailed generation records (hashed ids, outcomes, token counts). */
  generationRequestDays: 7,
  /** Stored shared-plan links. Enforced by each link's own expiry. */
  sharedLinkDays: 30,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes records past their retention period. Generation also prunes its own
 * records, but only when someone generates; this runs even on quiet days.
 */
export async function runRetentionCleanup(): Promise<{ generationRequests: number; sharedLinks: number }> {
  const { rowCount } = await pool.query(
    "DELETE FROM beta_generation_requests WHERE started_at < now() - $1 * interval '1 day'",
    [RETENTION.generationRequestDays],
  );
  const sharedLinks = await pruneExpiredShares();
  return { generationRequests: rowCount ?? 0, sharedLinks };
}

export function scheduleRetentionCleanup(): NodeJS.Timeout {
  const run = () =>
    runRetentionCleanup()
      .then((removed) => logger.info({ type: "retention", ...removed }, "retention cleanup"))
      .catch((err) => logger.warn({ type: "retention", err: err instanceof Error ? err.message : "unknown" }, "retention cleanup failed"));
  void run();
  const timer = setInterval(run, DAY_MS);
  timer.unref();
  return timer;
}
