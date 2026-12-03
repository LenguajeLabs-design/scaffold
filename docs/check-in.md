# Task 7: optional planning check-in

Branch: `codex/task-7-check-in`, from `d1a1043` (latest main including the Task 6 print correction). No push or deployment is part of this task.

## Storage and contract checkpoint

The only database schema addition is `ALTER TABLE scaffold_saved_lessons ADD COLUMN IF NOT EXISTS plan_settings jsonb` in the existing startup setup. The column is nullable with no default or backfill. Check-ins and timings stay outside the validated `lesson` JSON. No production database is contacted by local development or tests.

Account save/load contracts add optional `planSettings`, containing optional `checkIn: { choice, date }` and `lessonTimings: { lessonLength, stepMinutes }`. `choice` is the teacher's final `fade`, `hold` or `increase` selection, including an override of the suggestion. Observation choices are temporary UI input; they are not stored. Only the latest final choice and local calendar date are retained. There are no names, free-text observations, histories, new analytics or new model calls.

Omitting settings or an individual key preserves existing settings on account saves. Explicit `null` clears that key. Updates merge atomically in SQL, so changing check-in does not erase timings and vice versa. Clearing the last setting restores a null column. Null/empty settings are omitted from responses, keeping old rows' response shape. Malformed optional stored settings are omitted rather than hiding a usable lesson. API writes reject invalid choices/dates, unknown/free-text fields and out-of-range timings. Step totals need not match the lesson length; Print remains available and preserves entered values.

OpenAPI and generated client/Zod types change together. The generation request/response and prompt do not change. Startup upgrade and persistence tests run on an isolated local PostgreSQL database/schema. They check repeated startup, unchanged legacy rows and lesson JSON, fresh reloads, partial updates, older-client omission and explicit clearing. The existing GitHub regression workflow also runs this real-database check using its local test service.

The UI checkpoint will connect browser settings, account syncing, saved/shared plans, teacher choice and a separate next-lesson student page. Existing browser-only `lessonTiming` metadata will remain readable and can be synchronized through the new settings contract.
