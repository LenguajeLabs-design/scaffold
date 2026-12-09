# Codex task list

Work through these in order, **one task per branch**. Before each task, read `AGENTS.md` and `docs/ux-principles.md`. After each task, run the checks in `FEEDBACK_FIXES.md` ("Local checks") and report what changed, what you ran, and anything that failed.

How to use this file: copy the **Prompt** for the next task into Codex. When Codex finishes, do the **How to check** steps yourself before starting the next task.

> Your job in parallel with tasks 1–5: recruit the 20 testers (Facebook groups and LinkedIn posts). Tasks 1–5 should be live before the first tester opens the site.

---

## 1. Fix the sample plan

**Why:** The homepage's "Open the complete sample" is the first plan most visitors and reviewers see. Right now its "Why this support fits" shows "Not recorded in this saved plan" placeholders, because `DEMO_LESSON_PLAN` has no `scaffoldSummary` or `instructionalReasoning`.

**Prompt:**
> Read AGENTS.md. In `artifacts/speak-your-lesson/src/data/demo-lesson.ts`, complete `DEMO_LESSON_PLAN` so every section the plan page and print view show has real, fictional content: add `scaffoldSummary` and `instructionalReasoning` (evidence to gather, what students still own, when to fade, when to increase support), with a plain "why" for each support. Then change the plan page so that no saved plan shows "Not recorded…" text in the main view: hide a missing row, or show one plain next step. Keep older saved plans opening, copying and printing. Don't change the API. Run the local checks.

**How to check:** Open the homepage, then "Open the complete sample". No "Not recorded" anywhere, on screen or in print preview. Then open one of your old saved plans and confirm it still opens and prints.

---

## 2. Plan page: wording and layout

**Why:** The plan page has two H1s ("[plan title]" and "Plan a lesson"), uses system words, and puts reasoning before the materials the teacher came for.

**Prompt:**
> Read AGENTS.md and docs/ux-principles.md. On the plan page (`pages/Home.tsx`, `components/LessonPlanResults.tsx`):
> (1) Keep one H1, the plan title. Replace the second "Plan a lesson" heading and form with a compact "Your request · Edit" bar.
> (2) Order sections as: student materials (frames, vocabulary, "Print student page"), lesson goal and language objective, lesson flow, what to listen for and when to fade, then "Why this support fits" collapsed by default.
> (3) Replace system words with classroom words: no "Level 1–6", "planning diagnosis", "evidence judgment", "canonical".
> (4) Make "Why this support fits" one plain sentence per support.
> Keep the existing `<details>` sections keyboard-accessible. Don't change the API or saving. Run the local checks, including `test:planner-feedback`, and update its expectations only where wording intentionally changed.

**How to check:** Make a plan. The first thing you see is student materials and a print button. Press Tab through the page. Focus is always visible and you never get stuck. Ask yourself: would a homeroom teacher understand every word?

---

## 3. Bring the homepage look into the app

**Why:** The homepage has the brand (cream, navy, indigo, yellow, icons). The planner drops it for grey, `#111` Inter headings, and an Apple-blue Create button. That disconnect makes the app feel like a different, less finished product.

**Prompt:**
> Read AGENTS.md (Brand tokens, Section color coding) and open `docs/mockups/app-style.html` in a browser. It shows three screens: the paste step, the generating state, and the plan page. Restyle the planner and plan page to match it: cream background, navy text, Instrument Sans, `#081D35` primary buttons, indigo accent and focus ring, a "Step 1 of 3 · Paste your lesson" kicker, and Paste/Check/Print step cards. Use section color coding (lavender/pencil, mint/translate, peach/clipboard, lilac/route) with an icon and label. Remove every `#0071e3` (in `pages/Home.tsx` and `index.css`). Put the colors in CSS variables in `index.css`; don't hard-code hex values in components. Keep contrast at WCAG AA. Change styles and markup only, not behavior. Run the local checks and attach before and after screenshots.

**How to check:** Put the homepage and the planner side by side. They should look like one product. Search the code for `0071e3`; it should find nothing.

---

## 4. Print view

**Why:** Task 2 added a separate student print action that correctly isolates the frames and word bank. Keep that behavior and develop the teacher layout and student worksheet to match the print mockup, including useful writing space and reliable pagination.

**Prompt:**
> Read docs/ux-principles.md (Print rules) and open `docs/mockups/print-view.html`, then use the browser's Print preview. Rebuild `components/PrintableLesson.tsx` and `components/lesson-print.css` to match: 3 teacher pages + 1 student page. Page 1 has the title, tags, "Try this first" box, objectives, vocabulary, frames and materials. Page 2 has the lesson flow with optional teacher-entered minutes and "Say:" lines. Page 3 has what to listen for, when to fade, what students still own and notes. Reasoning prints only if an "Include reasoning" checkbox is on (off by default). Keep the existing separate "Print student page" action, printing only the student page in large type. Fix the page count footer. No step may split across pages (`break-inside: avoid`). Old saved plans must still print: skip sections that are empty. Run the local checks.
>
> Student page: add a name/date line, a 2–4 item student checklist, a full writing line under each frame plus 3 lines for their own sentence, and a student-friendly title. Keep it to 1 page in large type. Build on `components/StudentPage.tsx` and `components/student-page.css`, preserving Task 2's separation of student materials from teacher notes. Base the title and checklist on the actual lesson goal and task. For the prepared Grade 4 reading sample, examples are "What does the character's action show?" and "Name the action; say what it reveals; give a detail from the text." Other lessons need their own appropriate wording. The name/date lines are blank spaces on paper, not fields that collect or save student information.
>
> Include a short print tip explaining that the browser's "Headers and footers" setting controls automatic date and URL lines, including `127.0.0.1` in local previews. Check the export with that setting off; don't treat browser-added text as part of the worksheet.
>
> Teacher print: show each item once. Keep one classroom note and one fading section, and show one paragraph under "Listen for", using formative assessment only when Listen for is empty. Drop "Ready for less support" when the fading list already gives a readiness condition. Keep headings with their content using `break-after: avoid` on h2/h3. Replace "Linked to supplied observations; teacher review required" with plain classroom words. Drop the "No approved unit curriculum profile" line from print.
>
> Timing clarification: add one optional Lesson length box (minutes) near Print. A filled length suggests a split with short warm-up/exit parts and the main activity longest. Let teachers edit each step. Show a gentle note such as "Steps add up to 45 of 50 min" and a "Fit to 50 min" button that adjusts only the main activity. Never disable Print for a timing mismatch: print and save the times as entered. Save the optional timing metadata with browser-library plans and shared links, keeping old plans valid. Blank length prints no schedule. Do not change the API or AI prompt. Account timing sync and AI-suggested timings remain later work.

**How to check:** Print preview the sample plan and two of your own. Teacher plan ≤ 3 pages, student page = 1 page, no blank pages, the footer count is correct, and supplied step times print as entered. Check that a mismatched total leaves Print enabled, shows a gentle total, and can be fitted by changing only the main activity. Check that classroom notes and fading guidance each appear once, Listen for has one paragraph with formative assessment used only as a fallback, Ready for less support is absent when the fading list covers it, and h2/h3 headings stay with their content. Confirm the two removed phrases are absent. On the student page, check the student-friendly title, blank name/date lines, 2–4 checklist items, a full writing line under every frame, and 3 additional writing lines. Keep the type large and teacher notes excluded. Turn off the browser's "Headers and footers" option and confirm its automatic date and URL lines disappear.

---

## 5. Accessibility pass

**Prompt:**
> Read AGENTS.md (Accessibility). Audit the homepage, planner, plan page and print view against WCAG 2.2 AA. Use axe-core in the existing Playwright setup and also check by hand: heading order, one H1, keyboard-only use of every control (including Radix selects and dialogs), visible focus, contrast of the new brand colors, 200% text size, 320px width, and labels on icon-only buttons. Fix what you find. Add an axe check to `test:planner-feedback` so it fails on new serious or critical issues. List anything you couldn't fix and why.

**How to check:** Unplug the mouse, or just don't touch it. Create, read and print a plan using only Tab, Enter, Space and arrows.

---

## 6. Lesson X-ray (from pasted text)

**Why:** This is the core of the competition story. The teacher pastes their own lesson, and Scaffold shows the language hidden in it, which is the specialist lens they don't have.

**Prompt:**
> Read AGENTS.md (Instructional rules). When a teacher pastes lesson text, add a "What this lesson asks students to do with language" section. It should show 3–5 likely demands (for example "explain cause and effect in writing", "read a dense paragraph with new vocabulary"), each quoting or pointing to the line of the pasted text it comes from. Then show 1–2 suggested moves, each with a one-sentence why, and the printables those moves need. Let the teacher describe learners for *this task* with separate speaking, reading and writing descriptions (plain words, optional, not a 1–6 score). Keep demands (from the text) separate from observed difficulty (from the teacher's notes). Simplified text must keep the core ideas. Add the new fields as optional fields to the OpenAPI contract and regenerate the clients. Add 3 fictional fixtures to `fixtures/instructional-scenarios.json`. Log time from "Create support" to the first print as an anonymous timing metric, with no lesson content. Run all local checks.

**How to check:** Paste a real lesson of yours (with no student names). Does every demand point to something actually in your text? Would you use the 1–2 moves tomorrow?

---

## 7. Evidence check-in: fade, hold or increase

**Prompt:**
> Add an optional "How did it go?" check-in to a saved plan. In plain words, the teacher picks what they saw (e.g. "used the frame and explained in their own words", "copied the frame", "stayed silent"). Scaffold then suggests **fade**, **hold** or **increase** support for the next lesson, with a one-sentence why and an updated student page. Store only the teacher's choice and the date, with no free-text student details. Optional fields only, and old plans still work. Run all local checks.

**How to check:** Open a saved plan, do a check-in, and confirm the next-lesson suggestion makes sense and that the student page changes in the direction you'd expect.

---

## 8. Privacy and evaluation baseline

**Prompt:**
> (1) Before generation, flag likely student names or identifiers in pasted text and notes, and let the teacher remove them. Word it as help, not a guarantee ("We look for names, but please check").
> (2) Let a signed-in teacher delete one plan or all of their saved plans, with confirmation.
> (3) Make the privacy page, the in-app privacy note and actual data handling say the same thing. List any mismatch you find before changing copy.
> (4) Write `docs/evaluation-baseline.md`: how to run the fictional scenarios against the live model, what to score using `reviewFor`, and a results table to fill in. Don't add research data collection.
> Run all local checks.

**How to check:** Paste fictional text with a made-up name and see it flagged. Delete a test plan and confirm it's gone after a refresh and on another device.

---

## 9. Home-language bridge (for students new to English)

**Why:** Educator feedback asked for connections to home languages. Students at the earliest stages of English (roughly WIDA 1–2) can understand the big idea in their strongest language first, then attach the English words to it. This is a key part of what an EAL specialist adds when co-planning. It has to add **no extra step** for teachers who don't need it.

**Prompt:**
> Read AGENTS.md (Instructional rules, Student privacy, Plain language on screen). Add an optional home-language bridge to the finished lesson plan.
>
> (1) **Trigger.** Only when the plan's language support is "Intensive language support" or "High language support" (values `1` and `2` in `lib/lesson-presentation.ts`), show one button below the vocabulary section of the plan: "Add home-language support". Don't change the planner input form. Never show it for other support levels or for plans without a support level.
>
> (2) **Choose languages, no typing needed.** Clicking the button shows toggle buttons for common languages (Spanish, Arabic, Mandarin, Korean, Portuguese, French) plus "+ Other" with a short text box. Allow up to 3 languages. Helper text: "Only add languages you know students speak." Scaffold must never guess or suggest which languages students speak. Remember the last choice in `localStorage` on that device only (wrapped in try/catch, works without it). Don't send it to analytics or the account.
>
> (3) **Generate and add to the plan without rerunning it.** Add a new endpoint (optional fields in the OpenAPI contract, regenerate the clients) that takes the existing plan's key vocabulary, lesson goal and grade plus the chosen languages, and returns, per language:
> - the key vocabulary words translated (English | home language table);
> - a two-sentence, grade-appropriate preview of the lesson's big idea;
> - optionally one cognate tip, only where a real cognate exists (e.g. Spanish/Portuguese/French).
> Plus one teacher move: "Partners who share a language talk first, then share in English using the frame." The rest of the plan must not change.
>
> (4) **Instructional limits (put these in the AI instructions and in tests).** Never translate the full lesson, the source text, answers, or completed sentence frames. Sentence frames stay in English. The home language supports thinking and talking; the English task stays the same. Each part carries a one-sentence "why". Include a "When to reduce this support" line (e.g. once a student uses the English key words without checking the list, move the list to a reference card).
>
> (5) **Translation label.** Show "Translated by AI. Ask a speaker to check before printing." once per section, on screen and in print. If the model is unsure about a language, say so plainly instead of guessing.
>
> (6) **Section look.** New section "Home-language bridge" with its own icon and label (e.g. a bridge or globe icon), following the section color coding rules: never color alone. Plain classroom words only; no "Level 1–6" on screen.
>
> (7) **Print.** In the teacher print, add the section after vocabulary. Add the home-language words as cut-out desk cards on their own half page so students can keep them; the English student page stays as it is. Use fonts that render Arabic (right-to-left, `dir="rtl"`) and Chinese/Korean characters correctly.
>
> (8) **Saving and old plans.** Save the bridge with the plan as an optional field in browser-library plans, saved account plans and shared links. Plans without it must open, copy and print exactly as before.
>
> (9) **Privacy.** Languages are stored at class level only ("students who speak Arabic"). Never tie a language to a student name. No new research data collection; an anonymous `home_language_added` funnel event is acceptable only if it carries no language names.
>
> Add 2 fictional fixtures (e.g. Grade 2 plants with Spanish + Arabic; Grade 5 narrative with Mandarin). Run all local checks.

**How to check:** Make a plan with "Intensive language support". Click "Add home-language support", choose Spanish and Arabic, and confirm the section appears without the rest of the plan changing. Confirm frames stay in English and nothing translates the answers. Make a plan with "Moderate language support" and confirm the button doesn't appear. Print: the desk cards fit on half a page and Arabic reads right to left. Open an old saved plan and confirm it still opens and prints. Before release, ask one or two EAL specialists who speak the languages to check the translations and the two-sentence previews.
