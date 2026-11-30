# Rules for coding agents working on Scaffold

Scaffold helps homeroom (general education) teachers support multilingual learners when they get little or no time with an EAL specialist. A teacher pastes a lesson, checks the supports, and prints materials. Keep every change consistent with that goal.

Read before starting: `docs/ux-principles.md` (design direction), `docs/codex-tasks.md` (the ordered task list), `FEEDBACK_FIXES.md` (recent behavior and the local checks).

## Working rules

1. **One task per branch.** Work on one task from `docs/codex-tasks.md` at a time, on its own branch. Don't mix in unrelated refactors.
2. **Preserve uncommitted work.** Don't reset, stash, discard, or overwrite changes you didn't make. If the working tree has someone else's changes, ask first.
3. **Only one agent edits code at a time.** If another agent (Claude or Codex) has an open task on the same files, stop and ask.
4. **No hosting, backend, or login changes** unless the task names them: GitHub Pages frontend, Render API, Google sign-in, PostgreSQL saving.
5. **Don't deploy, push, merge, or delete branches** without the owner's explicit yes.
6. **Keep old saved plans and shared links working.** New response fields are optional. Never make an existing saved plan fail to open, print, or copy.
7. **Run the checks** listed in `FEEDBACK_FIXES.md` ("Local checks") before saying a task is done, and report any failure with its output.

## Student privacy

- No student names, records, or identifiable student work in code, fixtures, tests, screenshots, or examples. Use fictional content only.
- Identifier detection is an *aid* to the teacher, not a guarantee. Say so in the UI copy.
- Don't add research or analytics data collection beyond what exists until consent is settled.

## Instructional rules

- Supports must keep the thinking with the student. Simplified text keeps the core ideas; frames scaffold the language, not the answer.
- Keep speaking, reading, and writing descriptions separate. Don't collapse them into one score.
- Separate a lesson's *language demands* (from the pasted text) from *observed difficulty* (from the teacher's notes).
- Don't guess students' home languages or details of a book the teacher didn't paste.
- Every suggested support carries a short, plain "why".

## Plain language on screen

Teachers see classroom words, not system words. Avoid "Level 1–6", "planning diagnosis", "evidence judgment", "canonical", and "Not recorded" placeholders in the main view. When a value is missing, hide the row or offer one helpful next step.

## Accessibility (WCAG 2.2 AA)

- Text contrast is at least 4.5:1 (3:1 for large text and UI borders).
- Every control works by keyboard, with a visible focus ring.
- One `<h1>` per page. Headings go in order.
- Don't disable zoom. Layouts work at 320px wide and at 200% text size.
- Color is never the only signal. Section colors always come with an icon and a label.

## Brand tokens

Use the homepage brand in the app. Don't introduce Apple blue (`#0071E3`).

| Token | Value | Use |
|---|---|---|
| Background | `#FCFBF8` (cream) | Page background |
| Text | `#0F2D4A` (navy) | Body and headings |
| Primary button | `#081D35` | Main action ("Create support", "Print") |
| Accent | `#4D60CA` (indigo) | Links, focus ring, key words in titles |
| Highlight | `#FFD166` (yellow) | Underline under one key word. Use sparingly. |
| Kicker | `#2F7A3B` (green) | Small "Step 1 of 3" labels |
| Font | Instrument Sans (already bundled) | All app text |

### Section color coding

Use it the same way on screen and in print (in print, as a light tint or icon only):

| Section | Color | Icon |
|---|---|---|
| Lesson goal | lavender | pencil |
| Language objective | mint | translate |
| Sentence frames and vocabulary | peach | clipboard |
| Teacher moves and lesson flow | lilac | route |

Design targets: `docs/mockups/app-style.html` (screens) and `docs/mockups/print-view.html` (print). Match their layout and order. Their content is example text.
