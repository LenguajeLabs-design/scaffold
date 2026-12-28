# Match student prompts to the actual task

Base: main at b980416. A failing regression reproduced written-sentence prompts
for a Grade 1 oral retell and Grade 4 partner talk, including the next-lesson
pages. It also reproduced “Use a measurement as evidence” for Grade 4 evaporation
based only on a drawing. The generic checklist assumed writing; the evaporation
rule treated the word observations as proof of measurement data.

A narrow check of explicit task wording now uses say/point/show prompts for oral
tasks. Their frame hint and Increase checklist also avoid asking for written
sentences or work before writing. Existing written-task wording stays intact.
The evaporation prompt requires numeric quantities with measurement units in the
actual task, ignores task durations and apparatus capacities, and otherwise asks
for a detail as evidence. Titles, vocabulary and teacher notes cannot establish
measurements. No goal-extraction pipeline, checklist editor, API change, new
storage, analytics, URL fields or dependencies were added.

New fictional checks cover the three reported examples on original and next
student pages, supplied measurement data, measurement wording without data,
minutes used for task timing, and a beaker's capacity. Each reported example is
also rendered and verified as a one-page student PDF at a phone viewport. Existing
checklist tests are retained unchanged; the written-task fallback is explicitly
checked.

Validation: full workspace typecheck/build; all API suites including isolated
PostgreSQL usage/settings/pathways/shares/weekly checks; every browser package
suite, flagged pathways, practical print and Chromium/WebKit lesson-result checks.
No live model calls or production writes.

Phone print follow-up: this exposed a real interaction race. The shared-plan
loader schedules a result reveal after 100 ms. Its focus guard does not protect a
finger held on a button: touch focus comes at release. The reveal's smooth scroll
can move the button away before release, leaving the click on the surrounding
page. A scroll already started before pointer-down can cause the same problem.
The keyboard-only workaround did not exercise this behavior.

A local Chromium reproduction held a trusted touch through the timer and let the
native scroll animation run for 350 ms. Before the fix, the button moved from
about y=378 to y=935, the click targeted a DIV, and no print call occurred. The
same reproduction passes after the fix. The original CI log proves that click()
returned and the subsequent print-call wait timed out; it has no event trace, so
it cannot establish the exact event sequence of that historical failure.

The result section now records pointer-down and keyboard interaction, stops any
reveal scroll already moving the page, and suppresses later automatic reveals
for the open results. Normal button handlers remain unchanged. A new result after
clearing the old plan starts with the usual automatic reveal again.

The full print suite retains the original load/resize/click/PDF sequence with
pointer, focus, scroll, geometry and print-call evidence. Separate tests use
trusted touch taps at 390×844 on entry and after resize, and hold input across
a pending reveal. Chromium additionally tests a trusted touch during an already-
started scroll. WebKit uses a held pointer for the pending-reveal case because
separate CDP touch-start/end is specific to Chromium. Normal WebKit entry/resize
cases use trusted touch taps. The deterministic suite contains 12 Chromium and
9 WebKit phone cases, plus the three original full-sequence PDF fixtures. Every case
requires exactly one student window.print() invocation; there is no keyboard
fallback. Headless checks intercept window.print(), so native OS print dialogs
remain a manual device check. Both engines run in CI, with JSON event evidence
and failure screenshots uploaded even if the job fails.

Phone review: open an oral lesson and preview/print its student page, including an
Increase check-in. Check that all student directions can be said, pointed to or
shown. For drawing-only evaporation, confirm the checklist asks for a detail and
not a measurement.
