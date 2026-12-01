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
