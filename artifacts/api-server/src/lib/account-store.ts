import { pool } from "@workspace/db";
import type { Actor } from "./auth";
import { savedPlanSettings, type PlanSettings } from "./plan-settings";
import type { PathwayData } from "@workspace/api-zod";

export interface SavedAccountLesson {
  id: string;
  savedAt: string;
  title: string;
  gradeLevel: string;
  languageSupportLevel: string;
  topic: string;
  unitProfile?: string;
  lesson: Record<string, unknown>;
  planSettings?: PlanSettings;
}

export interface AccountProfile {
  id: string;
  email: string;
  marketingOptIn: boolean;
}

export interface AccountLessonInput {
  id: string;
  title: string;
  gradeLevel: string;
  languageSupportLevel: string;
  topic: string;
  unitProfile?: string;
  lesson: Record<string, unknown>;
  marketingOptIn?: boolean;
  planSettings?: PlanSettings;
}

export interface AdminAccountSummary {
  email: string;
  createdAt: string;
  updatedAt: string;
  marketingOptIn: boolean;
  savedLessonCount: number;
}

export interface AdminAccountsSummary {
  totalAccounts: number;
  marketingOptInAccounts: number;
  savedLessons: number;
}

export async function initializeAccountStore(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scaffold_accounts (
      id text PRIMARY KEY,
      email text NOT NULL,
      marketing_opt_in boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS scaffold_saved_lessons (
      account_id text NOT NULL REFERENCES scaffold_accounts(id) ON DELETE CASCADE,
      client_id text NOT NULL,
      title text NOT NULL,
      grade_level text NOT NULL,
      language_support_level text NOT NULL,
      topic text NOT NULL,
      unit_profile text,
      lesson jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (account_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS scaffold_saved_lessons_account_time
      ON scaffold_saved_lessons(account_id, updated_at DESC);
    ALTER TABLE scaffold_saved_lessons ADD COLUMN IF NOT EXISTS plan_settings jsonb;
    ALTER TABLE scaffold_saved_lessons ADD COLUMN IF NOT EXISTS unit_client_id text;
    ALTER TABLE scaffold_saved_lessons ADD COLUMN IF NOT EXISTS unit_stage text;
    CREATE TABLE IF NOT EXISTS scaffold_units (
      account_id text NOT NULL REFERENCES scaffold_accounts(id) ON DELETE CASCADE,
      client_id text NOT NULL,
      title text NOT NULL,
      grade_level text NOT NULL,
      pathway jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (account_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS scaffold_units_account_time ON scaffold_units(account_id, updated_at DESC);
  `);
}

export async function upsertAccount(
  actor: Actor,
  marketingOptIn = false,
): Promise<AccountProfile> {
  if (!actor.email) throw new Error("A verified account email is required");

  const { rows: [account] } = await pool.query<AccountProfile>(
    `
      INSERT INTO scaffold_accounts (id, email, marketing_opt_in)
      VALUES ($1, $2, $3)
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        marketing_opt_in = scaffold_accounts.marketing_opt_in OR EXCLUDED.marketing_opt_in,
        updated_at = now()
      RETURNING id, email, marketing_opt_in AS "marketingOptIn"
    `,
    [actor.id, actor.email, marketingOptIn],
  );

  return account;
}

export async function listAccountLessons(
  actor: Actor,
): Promise<SavedAccountLesson[]> {
  const { rows } = await pool.query<SavedAccountLesson>(
    `
      SELECT
        client_id AS id,
        updated_at AS "savedAt",
        title,
        grade_level AS "gradeLevel",
        language_support_level AS "languageSupportLevel",
        topic,
        unit_profile AS "unitProfile",
        lesson,
        plan_settings AS "planSettings"
      FROM scaffold_saved_lessons
      WHERE account_id = $1
      ORDER BY updated_at DESC
    `,
    [actor.id],
  );

  return rows.map(savedPlanSettings);
}

export async function saveAccountLesson(
  actor: Actor,
  input: AccountLessonInput,
): Promise<SavedAccountLesson> {
  const { rows: [lesson] } = await pool.query<SavedAccountLesson>(
    `
      INSERT INTO scaffold_saved_lessons (
        account_id,
        client_id,
        title,
        grade_level,
        language_support_level,
        topic,
        unit_profile,
        lesson,
        plan_settings
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb,
        NULLIF(jsonb_strip_nulls($9::jsonb), '{}'::jsonb))
      ON CONFLICT (account_id, client_id) DO UPDATE SET
        title = EXCLUDED.title,
        grade_level = EXCLUDED.grade_level,
        language_support_level = EXCLUDED.language_support_level,
        topic = EXCLUDED.topic,
        unit_profile = EXCLUDED.unit_profile,
        lesson = EXCLUDED.lesson,
        plan_settings = CASE WHEN $9::jsonb IS NULL THEN scaffold_saved_lessons.plan_settings
          ELSE NULLIF(jsonb_strip_nulls(COALESCE(scaffold_saved_lessons.plan_settings, '{}'::jsonb) || $9::jsonb), '{}'::jsonb) END,
        updated_at = now()
      RETURNING
        client_id AS id,
        updated_at AS "savedAt",
        title,
        grade_level AS "gradeLevel",
        language_support_level AS "languageSupportLevel",
        topic,
        unit_profile AS "unitProfile",
        lesson,
        plan_settings AS "planSettings"
    `,
    [
      actor.id,
      input.id,
      input.title,
      input.gradeLevel,
      input.languageSupportLevel,
      input.topic,
      input.unitProfile ?? null,
      JSON.stringify(input.lesson),
      input.planSettings === undefined
        ? null
        : JSON.stringify(input.planSettings),
    ],
  );

  return savedPlanSettings(lesson);
}

/** Ownership is always taken from the verified session, never the request. */
export async function deleteAccountLessons(actor: Actor, id?: string): Promise<void> {
  if (id === undefined) {
    // One statement: a failed deletion cannot leave half of "delete all" done.
    await pool.query(`WITH removed_units AS (DELETE FROM scaffold_units WHERE account_id = $1)
      DELETE FROM scaffold_saved_lessons WHERE account_id = $1`, [actor.id]);
    return;
  }
  await pool.query(
    `DELETE FROM scaffold_saved_lessons WHERE account_id = $1${id === undefined ? "" : " AND client_id = $2"}`,
    id === undefined ? [actor.id] : [actor.id, id],
  );
}

/**
 * Removes the profile, saved plans, pathways and shared links together, or none
 * of them. Hashed usage rows stay for their own seven-day retention.
 */
export async function deleteAccount(actor: Actor): Promise<void> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("DELETE FROM scaffold_shared_plans WHERE owner = $1", [actor.id]);
    await db.query("DELETE FROM scaffold_saved_lessons WHERE account_id = $1", [actor.id]);
    await db.query("DELETE FROM scaffold_units WHERE account_id = $1", [actor.id]);
    await db.query("DELETE FROM scaffold_accounts WHERE id = $1", [actor.id]);
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}

export interface SavedAccountUnit {
  id: string;
  title: string;
  gradeLevel: string;
  savedAt: string;
  pathway: PathwayData;
}

export async function listAccountUnits(actor: Actor): Promise<SavedAccountUnit[]> {
  const { rows } = await pool.query<SavedAccountUnit>(`SELECT client_id AS id, title,
    grade_level AS "gradeLevel", updated_at AS "savedAt", pathway
    FROM scaffold_units WHERE account_id = $1 ORDER BY updated_at DESC`, [actor.id]);
  return rows;
}

export async function saveAccountUnit(actor: Actor, pathway: PathwayData): Promise<SavedAccountUnit> {
  const { rows: [unit] } = await pool.query<SavedAccountUnit>(`INSERT INTO scaffold_units
    (account_id, client_id, title, grade_level, pathway) VALUES ($1,$2,$3,$4,$5::jsonb)
    ON CONFLICT (account_id, client_id) DO UPDATE SET title=EXCLUDED.title,
    grade_level=EXCLUDED.grade_level, pathway=EXCLUDED.pathway, updated_at=now()
    RETURNING client_id AS id, title, grade_level AS "gradeLevel", updated_at AS "savedAt", pathway`,
    [actor.id, pathway.id, pathway.title, pathway.gradeLevel, JSON.stringify(pathway)]);
  return unit;
}

export async function deleteAccountUnit(actor: Actor, id: string): Promise<void> {
  await pool.query(`WITH removed_unit AS (DELETE FROM scaffold_units WHERE account_id=$1 AND client_id=$2)
    UPDATE scaffold_saved_lessons SET unit_client_id=NULL, unit_stage=NULL
    WHERE account_id=$1 AND unit_client_id=$2`, [actor.id, id]);
}

export async function listAdminAccounts(): Promise<{
  summary: AdminAccountsSummary;
  accounts: AdminAccountSummary[];
}> {
  const [{ rows: [summary] }, { rows: accounts }] = await Promise.all([
    pool.query<AdminAccountsSummary>(
      `
        SELECT
          COUNT(*)::int AS "totalAccounts",
          COUNT(*) FILTER (WHERE marketing_opt_in)::int AS "marketingOptInAccounts",
          COALESCE((SELECT COUNT(*) FROM scaffold_saved_lessons), 0)::int AS "savedLessons"
        FROM scaffold_accounts
      `,
    ),
    pool.query<AdminAccountSummary>(
      `
        SELECT
          a.email,
          a.created_at AS "createdAt",
          a.updated_at AS "updatedAt",
          a.marketing_opt_in AS "marketingOptIn",
          COUNT(s.client_id)::int AS "savedLessonCount"
        FROM scaffold_accounts a
        LEFT JOIN scaffold_saved_lessons s ON s.account_id = a.id
        GROUP BY a.id, a.email, a.created_at, a.updated_at, a.marketing_opt_in
        ORDER BY a.created_at DESC
      `,
    ),
  ]);

  return {
    summary: summary ?? {
      totalAccounts: 0,
      marketingOptInAccounts: 0,
      savedLessons: 0,
    },
    accounts,
  };
}
