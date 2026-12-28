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

Follow-up: GitHub CI timed out waiting for the new mobile fixture's print action
after a viewport resize and pointer click. An initial keyboard-only follow-up
passed CI, but did not establish touch behavior. The PDF fixtures now use actual
touch taps. Additional tests cover phone entry, resize after load, 24 repetitions
of the original resize/mouse-click sequence, and a held interaction spanning the
100 ms result reveal. Chromium uses trusted touch input for the held interaction;
WebKit uses a held pointer because CDP touch start/end is Chromium-specific.
Normal entry/resize cases use actual touch taps in both engines. Each requires
exactly one student print call, without a keyboard fallback or added settling
sleep. Pointer targets, focus and scroll positions are retained in local test
results and printed on failure. Product behavior and PDF assertions are unchanged.

The original timeout has not been reproduced locally; the old CI log has no event
trace. It is therefore not established whether that failure was only test timing
or a product race. Do not describe the keyboard change as a proven button fix.

Phone review: open an oral lesson and preview/print its student page, including an
Increase check-in. Check that all student directions can be said, pointed to or
shown. For drawing-only evaporation, confirm the checklist asks for a detail and
not a measurement.
