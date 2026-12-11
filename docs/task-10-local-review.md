# Task 10: Language Pathway storage preview

Prepared December 11, 2026, on `codex/task-10-pathway-storage`. This is a local implementation review, not evidence of a production deployment. Task 10 adds manual pathway planning. AI drafting, file uploads, lesson-generation context and pathway check-ins remain Tasks 11–13.

## What a teacher can do

Open `/pathway-preview` in development, or build with `VITE_PATHWAY_PREVIEW=true`. Enter the five setup fields, then edit the sustained objective, genre and subtype, key language, ordered language functions, five stages and their weeks/frames, core words, optional topics and steady routines. New pathways are not automatically saved. Browser-only privacy suggestions let the teacher remove or keep possible identifiers in the overview before saving; suggestions are an aid, not a guarantee or a save gate.

The editor uses existing brand tokens and classroom wording. “Write my own” replaces the old science prototype’s genre-specific independent-stage label. The stage IDs remain `field`, `explore`, `joint`, `independent`, `reflect`. “Partner talk and rehearsal” stores the existing fixed routine value `partner rehearsal`.

Saving while signed out keeps the pathway in this browser. Saving while signed in also uploads that selected pathway. Signing in does not upload browser-only pathways. Open the saved-pathways panel to choose a copy; Refresh account pathways reloads account copies. Account failures leave a browser copy and allow explicit retry. Unavailable browser storage leaves the open editor intact and shows an error. Switching pathways or starting a new one asks before discarding unsaved edits; reloading or closing with unsaved edits uses the browser’s warning.

Print uses a dedicated landscape A4 sheet with the objective, final task, genre and language, five stage rows, the core word bank grouped by introduction stage, optional topics and routines with their reasons. The repository-template case prints on one page at 9pt, without browser headers/footers or navigation. Long teacher-entered content can continue onto additional pages rather than being clipped or reduced to tiny type. Native printers and browser print settings still need teacher review.

## Contract and storage

`lib/api-spec/openapi.yaml` defines the new schemas and account-unit routes. Generated clients are updated. Existing request and response schemas are unchanged; the existing delete-all route’s description now includes pathways. `lib/api-zod/src/pathway.ts` derives its validator from the generated schema and adds relationships that code generation does not enforce: whole/unique weeks within the unit, all five stages in order, unique word introductions/functions/routines and matching genre subtypes. The browser and API use this same validator. Unknown source-document fields are stripped before storage.

`scaffold_units` has account ownership, client ID, title, grade, pathway JSON and timestamps, with a composite primary key and account cascade. Startup adds nullable `unit_client_id` and `unit_stage` columns to saved lessons, without backfilling or changing lesson JSON. No lesson-link request fields are introduced in this task.

Verified Google accounts can list/save/delete pathways at `/api/account/units`. Ownership comes from authentication, never a body field. Deleting a pathway atomically unlinks its lessons and preserves lesson content/settings. The existing delete-all endpoint atomically deletes owned lessons and pathways. Browser confirmation lists local pathways too, and clears their library after successful account deletion. Lesson and pathway saves share deletion ordering so an already-pending save cannot undo deletion.

The dated privacy policy describes manual pathway contents, browser/account storage, explicit uploads and deletion. The paper pilot log is not collected. No AI calls, curriculum-profile activation, new analytics or access-gate changes are added.

## Preview access

The route is unlisted, noindex and excluded from the sitemap. Default production builds contain no pathway-preview route HTML. Flagged builds emit direct-entry HTML; the deployment workflow reads `VITE_PATHWAY_PREVIEW` with a default of `false`. This task does not turn the flag on in production. The existing access gate still applies. Task 11 will enable the reviewer preview and add AI drafting.

## Validation

All eight required checks in `FEEDBACK_FIXES.md` passed: typecheck, instructional tests, feedback tests, API build, frontend build, planner browser regression, print regression and home-language regression. The existing frontend sourcemap, large-chunk and Node deprecation warnings remain non-fatal. No live model calls were made.

The existing CI regression workflow also runs the pathway API, PostgreSQL and flagged-browser suites.

Additional checks:

- `pnpm --filter @workspace/api-server run test:pathways`: bounds, cross-field validation, source-field stripping, authenticated routes, ownership, malformed input and safe failures.
- `TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/scaffold_usage_test pnpm --filter @workspace/api-server run test:pathways:db`: isolated real PostgreSQL, actual pre-Task-10 schema, repeated startup, unchanged old rows, create/update/reload, ownership, unlinking without lesson/settings loss, one/all deletion and account cascade.
- Existing `test:settings:db` passed on the same isolated server, including old-client settings preservation, home-language bridge persistence and one/all deletion.
- Default production build: no preview HTML and no sitemap entry.
- `VITE_PATHWAY_PREVIEW=true pnpm --filter @workspace/speak-your-lesson run build`, then `pnpm run test:pathways`: setup/edit/save/reload; privacy removal; no upload on sign-in; account save retry and retrieval in another browser context; deletion retry; a delayed save followed by delete-all; blocked storage; keyboard use; axe checks at desktop, 320px and 200% text; one-page repository-template print and a one-page capacity case with 20 core words, three topics of eight words each and three routines.
- `pnpm install --offline --ignore-scripts --lockfile-only --frozen-lockfile`: workspace dependency/lockfile consistency.
- A comparison against the pre-task OpenAPI file confirmed existing endpoint shapes and all existing component schemas are unchanged. `git diff --check` passed.

Browser sign-in/account responses are mocked; API authentication is checked separately at the route boundary. Real production Google sign-in, deployed database availability, screen readers and physical printers are not established by these checks. The test fixture uses the already-committed pathway template, with synthetic test metadata; the teacher’s real unit-plan document was not read, quoted or committed.

Generated screenshots and the inspected one-page PDF are under ignored `test-results/pathways/` after the browser test. To review locally, run the flagged build and browser command above, or run the Vite development server and open `/pathway-preview` directly.
