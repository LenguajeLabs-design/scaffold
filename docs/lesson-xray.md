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

- Rough English token estimate (UTF-8 bytes / 4), refreshed December 3: input 4,595 → 5,428 (+833); output 1,259 → 1,449 (+190); combined +17.5%. This fixture keeps the base response unchanged and adds the X-ray.
- Median local response parsing/validation: 0.010 → 0.085 ms (+0.075 ms).
- Twenty paired requests through a fixed 20 ms provider stub: median 22.30 → 22.77 ms, about 2.1% slower. The stub simulates waiting only; this is **not real model generation latency**.
- Model, one-call generation, and the existing 3,000-token output cap are unchanged. X-ray content shares the existing response word budget.

These estimates are not billed token counts, production latency, or evidence of instructional quality. The 30% mocked slowdown threshold was not crossed. The live fictional spot check below supplements this estimate; actual classroom fit and production latency still need review.

## 6b: Planner and print

The lesson paste box is visible in the planner. Speaking, reading and writing are optional plain-text boxes with task-specific examples and a no-names reminder. Entering a lesson allows blank notes; either lesson text or a task description is still needed. In-flight request snapshots and recoverable drafts include the three observations, while opening an old/saved/shared plan clears them. Raw learner descriptions and complete pasted lessons are not added to saved/shared records; short source quotes and generated observation summaries remain with the plan.

The X-ray follows Student materials and precedes Lesson goal. Demand quotes use grey blocks; likely demands remain separate from learner observations. Teachers can edit interpretations and moves; original quotes stay read-only. Empty edited entries are removed on Done, with the section hidden if fewer than two usable demands remain. Both dedicated copy and full-plan copy include the X-ray. Browser/account saves and shared links preserve its optional data; malformed optional X-rays are omitted without rejecting an otherwise usable old plan.

Teacher print places the main move and materials on the overview, detailed teaching support with the lesson flow, and a compact X-ray with the listening/adjustment notes. The compact fictional case remains three teacher pages plus one student page. Longer saved plans continue rather than truncate. Student print retains only the existing frames, word bank, checklist and writing lines, without teacher quotes or explanations. Moves cannot name absent frames/word-bank content.

On narrow screens with enlarged text, the action buttons stay inline when their labels cannot fit comfortably in the floating toolbar. This keeps the toolbar from covering the plan at 200% text size.

## Anonymous first-print metric

The existing `/events` endpoint accepts `first_print_opened` with `surface: planner`, an integer `durationMs` from 0 through 86,400,000, and `printTarget: teacher | student`. It logs only those controlled values, without campaign, account/plan IDs, lesson text or learner descriptions. The browser request omits credentials and auth headers. Telemetry failure never blocks Print.

Timing starts on valid real generation submission, includes generation/review/edit time, and is sent once when the first actual browser print dialog is requested. Cancelling the preceding teacher print-options dialog does not count. It measures print-dialog intent, not successful paper output: the browser cannot verify whether the teacher later cancels the native dialog. Failed/abandoned generations, samples, opened saved/shared plans, reloads and expired timers do not produce fabricated timings. The timer stays in memory and adds no persistent identifier.

## Verification and remaining review

Local checks: workspace typecheck; API instructional/quote/route/account-compatibility and feedback/timing tests; API/frontend builds; planner/axe and print-view regressions; existing results/WebKit and practical-print regressions. `test:planner-feedback` includes `lesson-xray-checks.mjs`, covering source-only requests, three learner boxes, placement, 320/390/1440 px, 200% text, editing, copy, save/share/reload, optional fallback, PDF output and metric payloads. Fictional inputs only; no live generation calls.

All required checks passed, including 35 automated accessibility states with no axe violations. The in-app browser was also checked with Tab/Enter/Escape at 390 px: open the request, reach all three learner fields, close it, reach the new copy button, and confirm its Copied state. Teacher/student PDFs were rendered and inspected. Existing screen-reader/live Google/native-printer verification gaps remain; no new claim of full WCAG conformance is made.

The live fictional review and token/latency spot check are recorded below. Before release, review 3–4 actual lessons with no student names to judge whether each likely demand is meaningful and each move usable, and perform the production checks. Nothing is pushed or deployed by Task 6.

## December 3 live-review corrections

A captured reading response contained three matching quotes but a 188-character move. The former 180-character action limit rejected that move and hid the optional section. `xray-long-move.json` captures this regression. Action/why limits are now 300/240 characters in OpenAPI, regenerated validators/types, the reader and editing controls. Valid complete wording is retained; text is not truncated. Description/quote limits and strict normalized quote matching are unchanged. Malformed optional output still falls back to the base plan.

The prompt explicitly states the field limits and gives a compact overall budget. It preserves complete requested writing products, keeps frames optional, and avoids padding short sources with invented listening tasks or extra demands. Print gives detailed moves space beside the flow, groups each compact X-ray, and permits exceptionally long saved steps to continue while keeping their headings with text. Explicit `Fade when` / `Change or increase when` labels suppress duplicated fallback cues. Student titles/checklists handle the tested fractions and evaporation goals; arbitrary long goals use a short neutral title rather than a paragraph.

Final live examples use the owner-approved fictional mix, not actual classroom records: Grade 4 reading, Grade 5 literary-essay writing, Grade 4 science and a one-sentence fractions lesson. The first three retain three verified demands and the sparse case retains two, each with one move. The writing example retains drafted introductions **and** conclusions in both the activity and exit work. The sparse case remains provisional and records that observations are missing. Teacher judgment about usefulness is still required.

One matched reading spot check against the pre-X-ray prompt at `8ee32e0` took 23.74 s versus 36.20 s. Actual usage was 4,030 input + 1,300 output tokens versus 3,393 + 2,122: +637 input, −822 output, −3.4% combined. The new prompt also shortens repeated directions, so this cannot isolate the cost of X-ray alone. It is one pair, not a production latency estimate; the 30% slowdown guard was not crossed. The four final requests took 21.85–23.74 s and used 21,326 total tokens. Diagnosis, the initial correction pass, the final pass and the baseline comparison used ten generations / 53,358 total tokens. No automatic paid retries or additional model calls per teacher generation were introduced.

All required local checks pass after the corrections, including 35 automated accessibility states, longer-move edit/copy/save/share coverage, and the captured verbose-response print regressions. All four final live examples print as **three teacher pages with reasoning included and one student page**. All sixteen pages were rendered and inspected. The older verbose responses now use four/five teacher pages rather than six/seven, with complete objectives and student materials retained; arbitrary long saved content is still allowed to continue. The short legacy fixture remains two teacher pages. The refreshed PDFs, raw synthetic responses, timing/usage records and comparison notes are in the December 3 completion deliverables. No push or deployment was performed.

## December 3 ellipsis and preparation follow-up

The later curriculum-session review exposed another quote failure: the Grade 4 reading response inserted `...` into two of its three quotes, leaving too few verified demands. `fixtures/xray-ellipsis-reading.json` preserves that response's optional X-ray and the supplied published session targets, with the curriculum document and PDF pages 15–16 recorded. It contains no student data.

The prompt now requires one continuous source passage and forbids `…` and `...` inside `sourceQuote`. The server still tries normalized exact matching first. For shortened quotes, it matches every nonempty piece of at least eight characters in order within one paragraph, allowing ordinary line wrapping. If the complete source span fits 180 characters after whitespace normalization, it restores that exact passage, including omitted qualifications and original punctuation. Otherwise it retains only the longest independently matching piece of 8–180 characters. It never stitches distant passages, clips text or invents a bridge. The final recovered demand must pass the unchanged response schema; invalid demands and orphaned moves still fall back as before. Line references are always computed from source text. An ellipsis literally present in a fully matching source quote remains valid source punctuation.

Regression coverage checks the captured Grade 4 case (all three demands and its move now survive), Unicode/ASCII ellipses, original punctuation and wrapped lines, restored negations, distant/reversed pieces, paragraph boundaries, minimum piece length, repeated occurrences, unmatched pieces and recovery from an overlong raw quote. The prompt also prefers the existing printed frames, word bank, checklist and writing lines. Extra materials require one short `Prepare:` line in existing `teacherNotes`; no new fields, printable types or model calls were added. Existing notes already reach the screen, copy/save/share and teacher print.

Only Grade 4 reading was rerun live, using exactly the original request and `gpt-5.2`. It returned **two exact verified demands and one move in 23.45 s**, with no ellipses and a provisional judgment. Usage was 4,217 input + 1,170 output = 5,387 tokens. The prior request took 28.00 s and used 5,343 tokens; the observed differences are −16.3% time and +0.8% combined tokens, a single pair rather than a benchmark. The move uses printed frames, and one preparation note asks the teacher to choose an excerpt to reread/project/copy. Both PDFs were regenerated through the existing print views: **three teacher pages with reasoning and one student page**, all four rendered and inspected. Teacher print contains both full verified quotes and exactly one preparation note; student print is isolated. Exactly one provider completion was made; there were no paid retries.

All seven required local checks passed after these changes: typecheck, API instructional and feedback tests, both builds, planner/accessibility regressions and print regressions. The first sandboxed browser attempts could not bind a loopback server (`listen EPERM`); rerunning with local-server permission passed. Deliverables are in the parent workspace's `deliverables/task-6-ellipsis-followup-2026-12-03/`. The source remains a published session title and standards, not a full lesson with activities or teacher talk. No curriculum profile was activated, and this small rerun does not establish classroom usefulness or general preparation-note reliability. No push or deployment was performed.

## Release check: plans without an X-ray

The first Task 6 pull-request check exposed a pagination regression in `test-practical-print.mjs`: detailed teaching support at the top of the lesson flow pushed the older writing fixture's exit ticket onto a fourth teacher page. Plans without a usable X-ray now print that detailed support once with the reference notes, keeping the main move on the overview and leaving room for the complete sequence. Plans with an X-ray keep their existing support placement. Support-only plans still retain their full content when optional assessment/adjustment sections are absent.

The unchanged three-page assertion passes again, both the default and reasoning-included writing PDFs are three pages, and all three reasoning-included pages were rendered and inspected. Added placement assertions confirm the older plan's teaching support is retained once. All seven required local checks plus the practical-print check passed after the correction; long saved plans still continue rather than truncate. This is a print-only release correction, with no form, validation, saved-plan, API or event behavior change.
