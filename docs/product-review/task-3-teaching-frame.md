# Keep the frame tied to the teaching move

Base: main at b980416. The first failing regression reproduced the Grade 5
argument example: a teaching move about explaining evidence had no quoted frame,
so Increase selected “My claim is ____.” from list order instead of requesting a
choice. The same fallback also filtered by length and could drop a target frame.

An optional teachingMoveFrame field now links the target move to an exact entry
in sentenceFrames. Generation instructions name that link and distinguish an
evidence-to-claim frame from a claim-only frame. Server validation discards links
to absent frames. Old responses and saved plans remain valid; no migration is
needed. The API specification and generated clients include the optional field.

The plan display and next-student-page selection use the same link. A single
confident quoted frame still works in an older plan. Otherwise Increase keeps no
frame until the teacher chooses in a radio picker showing the existing lesson
goal and teaching move. The picker is also available to change a linked choice.
Saving records the exact frame alongside the lesson and check-in, so preview,
printing, browser saves, account saves and shares keep the same choice. Frame
length and array order cannot displace it; complete original materials remain
available in the original student page. No new observation or free text is
collected, and no analytics event or URL field is added.

Fictional tests cover linked/unlinked/ambiguous/stale links, reordering, long
frames, the Grade 5 picker before preview, keyboard/axe at 320px and 200% text,
refresh/reorder/share/print consistency, optional API fields, invalid-link removal,
and real PostgreSQL persistence. Existing dense/empty/long worksheet checks remain.

Validation: full workspace typecheck/build; all API suites and isolated PostgreSQL
usage/settings/pathways/shares/weekly checks; all browser package suites, flagged
pathways, practical print and Chromium/WebKit lesson-result checks. No live model
calls or production writes.

Phone review: open an old argument plan, choose Increase, pick the evidence-link
frame, then preview and print. Reopen it and confirm the same frame is selected;
check the picker with enlarged text and the phone keyboard.
