# Task 6: Lesson X-ray

Local branch: `codex/task-6-lesson-xray`, based on merged Tasks 4–5 (`8ee32e0`). No push or deployment is part of this task.

## 6a: API checkpoint

The request adds optional `learnerContext.speaking`, `.reading`, and `.writing` strings, each limited to 300 characters. Notes can be empty when pasted lesson material is present. The existing support selection remains compatible; new learner descriptions are observations, not scores. No approved curriculum profile is activated.

The optional `lessonXray` response contains 2–5 demands and 1–2 moves. Demands use speaking/listening/reading/writing modes. Each has a source quote and server-computed line range. Moves link to demand IDs and name only existing student-page materials: frames, word bank, checklist, writing lines. No additional printable types or model calls are introduced.

Quote matching folds whitespace and straight/curly quotation marks, preserves case, and maps the match back to original source lines, including CRLF and blank lines. Repeated identical quotes use the first match. Displayed quotes retain the original punctuation with whitespace collapsed. Model line numbers are ignored. Unmatched or malformed demands are dropped, their links removed, and orphaned moves dropped. Fewer than two valid demands (or no usable moves) omits the X-ray while returning the complete base plan. The pasted text supports the quotation, not the truth of a generated instructional interpretation; teachers still review likely demands.

OpenAPI is the source of truth; Orval regenerates React types and Zod schemas. New fields are optional, so existing generated responses, account records and shared plans remain valid. Quotes are short excerpts; this feature does not add storage of the complete pasted lesson or learner descriptions.

`test:instructional` includes the new `test-lesson-xray.mjs` checks. Three additional fictional scenarios cover distinct learner modes, missing observations, and sparse/untrusted lesson text. Mocked route tests check successful fallback rather than generation errors.

## Offline cost/speed check

Run `node scripts/benchmark-lesson-xray.mjs` from `app/`. It compares the prompt at `8ee32e0` with the new prompt using a fictional reading lesson and a three-demand/one-move response.

- Rough English token estimate (UTF-8 bytes / 4): input 4,595 → 5,020 (+425); output 1,259 → 1,449 (+190); combined +10.5%.
- Median local response parsing/validation: 0.012 → 0.094 ms (+0.082 ms).
- Twenty paired requests through a fixed 20 ms provider stub: median 21.28 → 21.92 ms, about 3.0% slower. The stub simulates waiting only; this is **not real model generation latency**.
- Model, one-call generation, and the existing 3,000-token output cap are unchanged. X-ray content shares the existing response word budget.

These estimates are not billed token counts, production latency, or evidence of instructional quality. The 30% mocked slowdown threshold was not crossed. Real model speed and output quality remain to be checked with 3–4 anonymized real lessons before release, as requested.

## 6b: Planner and print

The lesson paste box is visible in the planner. Speaking, reading and writing are optional plain-text boxes with task-specific examples and a no-names reminder. Entering a lesson allows blank notes; either lesson text or a task description is still needed. In-flight request snapshots and recoverable drafts include the three observations, while opening an old/saved/shared plan clears them. Raw learner descriptions and complete pasted lessons are not added to saved/shared records; short source quotes and generated observation summaries remain with the plan.

The X-ray follows Student materials and precedes Lesson goal. Demand quotes use grey blocks; likely demands remain separate from learner observations. Teachers can edit interpretations and moves; original quotes stay read-only. Empty edited entries are removed on Done, with the section hidden if fewer than two usable demands remain. Both dedicated copy and full-plan copy include the X-ray. Browser/account saves and shared links preserve its optional data; malformed optional X-rays are omitted without rejecting an otherwise usable old plan.

Teacher print includes the X-ray after the lesson sequence, using available flow-page space. The compact fictional case remains three teacher pages plus one student page. Longer plans continue rather than truncate. Student print retains only the existing frames, word bank, checklist and writing lines, without teacher quotes or explanations. Moves cannot name absent frames/word-bank content.

On narrow screens with enlarged text, the action buttons stay inline when their labels cannot fit comfortably in the floating toolbar. This keeps the toolbar from covering the plan at 200% text size.

## Anonymous first-print metric

The existing `/events` endpoint accepts `first_print_opened` with `surface: planner`, an integer `durationMs` from 0 through 86,400,000, and `printTarget: teacher | student`. It logs only those controlled values, without campaign, account/plan IDs, lesson text or learner descriptions. The browser request omits credentials and auth headers. Telemetry failure never blocks Print.

Timing starts on valid real generation submission, includes generation/review/edit time, and is sent once when the first actual browser print dialog is requested. Cancelling the preceding teacher print-options dialog does not count. It measures print-dialog intent, not successful paper output: the browser cannot verify whether the teacher later cancels the native dialog. Failed/abandoned generations, samples, opened saved/shared plans, reloads and expired timers do not produce fabricated timings. The timer stays in memory and adds no persistent identifier.

## Verification and remaining review

Local checks: workspace typecheck; API instructional/quote/route/account-compatibility and feedback/timing tests; API/frontend builds; planner/axe and print-view regressions; existing results/WebKit and practical-print regressions. `test:planner-feedback` includes `lesson-xray-checks.mjs`, covering source-only requests, three learner boxes, placement, 320/390/1440 px, 200% text, editing, copy, save/share/reload, optional fallback, PDF output and metric payloads. Fictional inputs only; no live generation calls.

All required checks passed, including 35 automated accessibility states with no axe violations. The in-app browser was also checked with Tab/Enter/Escape at 390 px: open the request, reach all three learner fields, close it, reach the new copy button, and confirm its Copied state. Teacher/student PDFs were rendered and inspected. Existing screen-reader/live Google/native-printer verification gaps remain; no new claim of full WCAG conformance is made.

Before release: review 3–4 real lessons with no student names, assess whether each likely demand is meaningful and each move usable, and measure actual model latency/token usage. Those live checks remain intentionally outstanding. Nothing is pushed or deployed by Task 6.
