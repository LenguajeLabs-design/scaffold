# Written retells and measurement evidence

This small follow-up to #64 starts from main c8a83ba. Two separate regression
tests failed before the implementation changed: an explicitly written retell
received oral prompts, and a 50 mL glass beaker used as a prop caused a drawing
task to request measurement evidence.

Explicit writing requirements in the goal, language objective, activity or exit
ticket now take precedence over oral keywords such as retell. Original and next
student pages use the same decision; an oral-only retell remains oral.

Measurement prompts require explicitly supplied or recorded data beside a
numeric value. Equipment capacities, drawing dimensions and instructions to
take future measurements use the detail-as-evidence fallback. The check is
deliberately conservative; it does not infer data from a topic, title or notes.

Run `pnpm run test:student-checklists` for the two focused tests. They cover
writing directions in three task fields, fade/hold/increase pages, apparatus
adjectives, drawing arrows, future measurement directions, and supplied readings.
CI runs the same checks. No schema, storage or generation changes are included.

Validation passed: both focused tests, workspace typecheck, API instructional
and feedback checks, API/frontend builds, planner-feedback, print-view including
Chromium/WebKit taps and PDFs, sharing, home-language, welcome-back and survey.
The first commit contains the failing regressions; the second fixes them.
All cases are fictional. No live AI calls, merges or production changes.
