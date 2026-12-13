import { randomBytes } from "node:crypto";
import { pool } from "@workspace/db";
import type { Actor } from "./auth";

/** Shared links stop working after this many days and their rows are deleted. */
export const SHARE_LIFETIME_DAYS = 30;
/** Bounds how many working links one teacher (or guest browser) can hold. */
export const MAX_ACTIVE_SHARES = 50;

export interface ShareSummary {
  id: string;
  title: string;
  createdAt: string;
  expiresAt: string;
}

export class ShareLimitError extends Error {}

/** 128 random bits, URL-safe. Unguessable, and unrelated to the plan or teacher. */
export function newShareId(): string {
  return randomBytes(16).toString("base64url");
}

export const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export async function initializeShareStore(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scaffold_shared_plans (
      id text PRIMARY KEY,
      owner text NOT NULL,
      title text NOT NULL,
      snapshot jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL
    );
    CREATE INDEX IF NOT EXISTS scaffold_shared_plans_owner ON scaffold_shared_plans(owner, created_at DESC);
    CREATE INDEX IF NOT EXISTS scaffold_shared_plans_expiry ON scaffold_shared_plans(expires_at);
  `);
}

/** Expired links are deleted, not just hidden. */
export async function pruneExpiredShares(): Promise<number> {
  const { rowCount } = await pool.query(
    "DELETE FROM scaffold_shared_plans WHERE expires_at <= now()",
  );
  return rowCount ?? 0;
}

export async function createShare(
  actor: Actor,
  title: string,
  snapshot: Record<string, unknown>,
): Promise<ShareSummary> {
  await pruneExpiredShares();
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    // Serialize per owner so concurrent requests can't pass the limit together.
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`share:${actor.id}`]);
    const { rows: [count] } = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM scaffold_shared_plans WHERE owner = $1",
      [actor.id],
    );
    if (count.count >= MAX_ACTIVE_SHARES) throw new ShareLimitError();
    const { rows: [row] } = await db.query<ShareSummary>(
      `INSERT INTO scaffold_shared_plans (id, owner, title, snapshot, expires_at)
       VALUES ($1, $2, $3, $4, now() + $5 * interval '1 day')
       RETURNING id, title, created_at AS "createdAt", expires_at AS "expiresAt"`,
      [newShareId(), actor.id, title, JSON.stringify(snapshot), SHARE_LIFETIME_DAYS],
    );
    await db.query("COMMIT");
    return row;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}

export async function readShare(
  id: string,
): Promise<{ snapshot: Record<string, unknown>; expiresAt: string } | null> {
  const { rows: [row] } = await pool.query(
    `SELECT snapshot, expires_at AS "expiresAt" FROM scaffold_shared_plans
     WHERE id = $1 AND expires_at > now()`,
    [id],
  );
  return row ?? null;
}

export async function listShares(actor: Actor): Promise<ShareSummary[]> {
  await pruneExpiredShares();
  const { rows } = await pool.query<ShareSummary>(
    `SELECT id, title, created_at AS "createdAt", expires_at AS "expiresAt"
     FROM scaffold_shared_plans WHERE owner = $1 ORDER BY created_at DESC`,
    [actor.id],
  );
  return rows;
}

/** Turning a link off deletes the stored copy. Only its creator can do it. */
export async function deleteShare(actor: Actor, id: string): Promise<boolean> {
  const { rowCount } = await pool.query(
    "DELETE FROM scaffold_shared_plans WHERE id = $1 AND owner = $2",
    [id, actor.id],
  );
  return (rowCount ?? 0) > 0;
}

export async function deleteAllShares(actor: Actor): Promise<number> {
  const { rowCount } = await pool.query(
    "DELETE FROM scaffold_shared_plans WHERE owner = $1",
    [actor.id],
  );
  return rowCount ?? 0;
}
