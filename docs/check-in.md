# Task 7: optional planning check-in

Branch: `codex/task-7-check-in`, from `d1a1043` (latest main including the Task 6 print correction). No push or deployment is part of this task.

## Storage and contract checkpoint

The only database schema addition is `ALTER TABLE scaffold_saved_lessons ADD COLUMN IF NOT EXISTS plan_settings jsonb` in the existing startup setup. The column is nullable with no default or backfill. Check-ins and timings stay outside the validated `lesson` JSON. No production database is contacted by local development or tests.

Account save/load contracts add optional `planSettings`, containing optional `checkIn: { choice, date }` and `lessonTimings: { lessonLength, stepMinutes }`. `choice` is the teacher's final `fade`, `hold` or `increase` selection, including an override of the suggestion. Observation choices are temporary UI input; they are not stored. Only the latest final choice and local calendar date are retained. There are no names, free-text observations, histories, new analytics or new model calls.

Omitting settings or an individual key preserves existing settings on account saves. Explicit `null` clears that key. Updates merge atomically in SQL, so changing check-in does not erase timings and vice versa. Clearing the last setting restores a null column. Null/empty settings are omitted from responses, keeping old rows' response shape. Malformed optional stored settings are omitted rather than hiding a usable lesson. API writes reject invalid choices/dates, unknown/free-text fields and out-of-range timings. Step totals need not match the lesson length; Print remains available and preserves entered values.

OpenAPI and generated client/Zod types change together. The generation request/response and prompt do not change. Startup upgrade and persistence tests run on an isolated local PostgreSQL database/schema. They check repeated startup, unchanged legacy rows and lesson JSON, fresh reloads, partial updates, older-client omission and explicit clearing. The existing GitHub regression workflow also runs this real-database check using its local test service.

## Teacher check-in and next-lesson page

Saved plans have an optional, keyboard-accessible “How did it go?” section. Its four fixed observation choices describe the students the teacher was watching, with the reminder “This is a quick note for your planning, not an assessment.” There is no free-text observation box. Explaining independently suggests fade; using the frame with an original idea suggests hold; copying without an original idea suggests more targeted support; limited output suggests hold and a brief supported rehearsal, not a conclusion about understanding. These are provisional planning rules, not validated learner assessments or proficiency scores.

The suggestion has a one-sentence reason. The teacher can choose fade, hold or increase with one click, then explicitly save that final choice and preview the next student page. Only the final choice and local date persist. Reopening a saved check-in restores the final action without reconstructing the temporary observation. Original lesson text, objectives, teacher print and original student materials remain intact.

The next-lesson worksheet is a separate preview/print action. Fade removes full printed frames while retaining the word bank and task criteria. Hold keeps the available frames. Increase prioritizes partner rehearsal, a shorter collaboratively written parallel model when needed, and at most one existing frame. It prefers a frame explicitly matched in the teaching move when available. No extra worksheet type, generated answer or model call is added. The teacher still chooses ideas, wording and the amount of support appropriate for the students observed.

To keep the next worksheet one page in large type, it selects complete existing materials: at most three frames (one for increase), 140 characters per frame / 180 combined, and five word-bank entries of at most 28 characters each / 84 combined. Oversized items are omitted as whole items, never cut or paraphrased. Preview shows the selected counts and points to the complete original student page. The task checklist, blank name/date line and writing lines remain. Long original plans continue normally; this limit applies only to the separate next-lesson version.

## Browser/account compatibility and sync

Browser and shared snapshots carry optional `planSettings`. Historical singular `lessonTiming` metadata remains readable; its values move into `planSettings.lessonTimings` on a settings change or account save. New timing/check-in changes automatically save to a signed-in account. Guests keep browser storage and can sign in later. Requests and updates for the same plan are ordered so a delayed sign-in or prior timing save cannot replace a newer choice. Local pending settings survive a failed account save and stale account responses; a plain retry action is available. A browser-only `settingsPending` boolean tracks retry state; it is not shared, sent to the API or placed in `plan_settings`.

Clearing Lesson length sends an explicit null for timings while preserving check-in. Partial updates include known local settings, including older unsynced timings, and preserve omitted server keys. Opening an account plan refreshes the controls when settings arrive. Original copy/edit/share behavior remains; sharing carries the final choice/date and timings, not the temporary observation. No check-in data is sent to analytics. Existing Print remains available even if account saving fails or step totals differ.

## Verification

All required local checks pass: workspace typecheck, API instructional/settings and feedback tests, API/frontend builds, planner/accessibility and print regressions. The practical-print check also passes. The real PostgreSQL upgrade test passes on the isolated local test database, with no production connection. The browser suite uses a fictional Google adapter and mocked account API in two isolated browser sessions; it checks legacy timing migration, teacher overrides, local reload/share, delayed sign-in/saves, failures/retry, clearing timings without erasing check-in, and unchanged original lesson/student content.

New accessibility checks cover the preview, 320/390/1440 px and 320 px with 200% text; no serious/critical or heading-order issues were found. All twelve sample/long/sparse/dense next-worksheet PDFs (fade/hold/increase) are one page and were rendered and visually inspected. Complete selected frames are retained. Verification artifacts and a local review page are in the parent workspace's December 4 Task 7 deliverables. No live model call, push or deployment was performed. Production Google sign-in, actual cross-device account access, a screen reader and a physical printer still need release verification. The production database migration has not been applied by this task.
