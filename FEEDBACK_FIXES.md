# Feedback fixes

These changes address the November 28, 2026 feedback. They are prepared locally; this file is not evidence of a production deployment.

## Planner behavior

- Opening a saved or shared plan restores its grade, task-specific support level, and topic. Unrelated notes and pasted lesson material are cleared. An unfinished draft stays recoverable in component memory while the teacher browses saved plans; it is not persisted as a new browser-storage record.
- Older plans do not have their original classroom notes reconstructed. Teachers supply current evidence before generating an adaptation.
- Completed generation uses the submitted request, rather than the form's later values. If the teacher changes the form during a request, the completed plan restores its submitted settings and keeps the intervening draft recoverable.
- Full content and language objectives are visible outside Edit mode. The support summary uses a complete generated sentence or the first complete legacy support line, without a character cutoff.
- The viewport no longer limits zoom. Existing print and copy behavior includes the evidence judgment and any recorded ownership and adjustment guidance.

## Instructional contract

`scaffoldSummary` and `instructionalReasoning` are optional additions to the lesson response, so older saved plans, shared links, and API responses remain valid. New reasoning distinguishes supplied observations from generated interpretations, records a supported or provisional judgment, and names evidence to gather, student-owned work, fading conditions, and conditions for changing or increasing support. “Supported” refers to a proposed connection with supplied observations, not verified effectiveness or formal learner assessment.

The prompt acknowledges missing evidence, avoids guessing home languages and book details, chooses assessment formats for the goal, and checks writing readiness through the Teaching and Learning Cycle. Teacher notes and lesson material stay separate from source guidance. No draft curriculum profile is enabled; a supplied unit label does not establish approved alignment. These remain clearly labeled general instructional suggestions.

The ten fictional cases in `artifacts/api-server/fixtures/instructional-scenarios.json` cover reading evidence, missing observations, copied responses, readiness to fade, writing readiness, joint construction, book-title limits, language choices, unsupported units, and untrusted materials. Their `expectedJudgment` and `reviewFor` entries are review criteria, not claims about observed model behavior.

## Public site

The frontend build emits individual public-route HTML files, metadata readable without JavaScript, a current 1200 × 630 sharing image, robots.txt, sitemap.xml, and a distinct noindex 404 page. Public directory routes accept trailing slashes; redirect handling preserves shared-plan queries and hashes. The homepage and About content are rendered from the same React components used by the app. About, privacy, and methodology information remain accessible during a private beta.

The public homepage describes the working paste-text flow and removes the inactive upload demonstration. Private admin and development previews are excluded from the sitemap. `/landing-preview/` remains an alias with a homepage canonical and noindex.

## Local checks

From `app/`:

```bash
pnpm run typecheck
pnpm --filter @workspace/api-server run test:instructional
pnpm --filter @workspace/api-server run test:feedback
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/speak-your-lesson run build
pnpm run test:planner-feedback
pnpm run test:print-view
```

The browser regression command serves the built files with directory redirects and genuine missing-page statuses, and intercepts all API traffic with fictional responses. It checks restoration, draft recovery, full objectives, submission metadata, legacy guidance and shared links, evidence guidance, print visibility, mobile layout, enlarged text, About access, and page metadata. It also runs axe-core, failing on serious/critical findings, and checks headings, validation focus, keyboard navigation, dialog focus return and reflow. It makes no live generation calls. Screenshots and `accessibility.json` are written to the ignored `test-results/feedback/` directory. See `docs/accessibility-audit.md` for scope, fixes and manual verification limits.

To rebuild the sharing image from the editable HTML design, run `node scripts/render-social-image.mjs`. Its PNG is committed as a normal public asset; deployment does not require a browser.

## Before release

1. Review the scoped changes alongside pre-existing work. Deploy the compatible API contract and prompt before the frontend.
2. Verify actual deployed responses for `/`, `/planner/`, `/classroom-copilot/`, `/about/`, `/robots.txt`, `/sitemap.xml`, and an unknown URL. Check both direct entry and refresh, including a fictional shared-plan URL.
3. Inspect the delivered HTML and a real sharing preview. Confirm the new image is reachable.
4. Run a small, authorized live-output review using the fictional scenarios. Check recommendations against their review criteria. Contract checks and mocked UI checks do not establish instructional quality.
5. Confirm production Google sign-in and cross-device retrieval. Local mocked checks do not establish production account availability.

Automatic duplicate management and broader library redesign are later enhancements. Human curriculum approval remains a separate requirement before enabling any curriculum-grounded pilot.

## Task 4 print layout (local)

Teacher print uses three reading sections: teaching at a glance, the numbered lesson flow, and listening/adjustment/notes. Exact repeated content is removed, classroom notes and fading each have one section. Listen for has one paragraph, preferring the listening guidance and using formative assessment only when that guidance is empty. A fading list with an explicit readiness condition takes precedence over the separate Ready for less support cue; the cue remains when the list supplies no condition. Explicit "Why" notes and the likely-barrier explanation print only when the teacher checks **Include reasoning** (off by default). An optional Lesson length near Print suggests a deterministic split, with short warm-up/exit parts and the main activity longest. Teachers can edit each step in Print options. A gentle total shows how the steps compare with the lesson length, and **Fit to … min** changes only the main activity. Printing always remains available and preserves entered times even when totals differ. If the other steps already exceed the length, Fit asks the teacher to shorten another step rather than creating a negative main activity. Blank length prints no schedule or source duration annotations. Optional timing metadata is saved with browser-library records and shared snapshots, and is preserved when account records reload. Task 7 adds optional plan settings to account save/load so signed-in teachers can sync timings across devices; historical browser/share timing metadata remains readable. The generation API, its response schema and AI prompt are unchanged.

The student worksheet includes a blank name/date line, a task-based checklist, every supplied frame and word-bank entry, one full writing line per frame, and three lines for the student's own sentence. The title uses an explicit matching task or the actual lesson goal. No student information is collected. The prepared sample and fictional writing/legacy fixtures are checked as one student page; long supplied text continues rather than being cut off or reduced to tiny type.

Browser page counters show actual physical page totals. Turn off the browser's **Headers and footers** option to suppress automatic dates and URLs. PDF checks use Chromium with that option off; native printer output still depends on the teacher's browser and paper settings.

## Task 8 privacy (local)

The planner checks notes, pasted lesson text and separate speaking/reading/writing context for possible names, emails, phone numbers and identifiers in the browser. Copilot checks its classroom note too. Teachers can remove or keep each suggestion; unresolved suggestions do not disable creation. No flagged text, Keep decision, research event or new analytics field is sent anywhere. Detection can miss details and is not a guarantee.

Confirmed single/all saved-plan deletion removes the owned account rows, including check-in/timing `plan_settings`, and this browser's plan library. Pending saves cannot restore the deleted local IDs. Failed account deletion keeps browser plans for retry. Account copies are reconciled at the next successful account refresh using a browser-only hashed account-owner marker. Other accounts, independent shared copies, Copilot sessions, account profiles and operational records are outside this deletion. No schema migration was added.

The pre-change data-flow inventory and wording mismatches are in `docs/privacy-data-audit.md`. About and the standalone policy share `lib/privacy-policy.ts`; in-app reminders explain browser review and API/OpenAI submission. `docs/feedback-consent.md` contains the Google Forms consent options and follow-up message, without changing the form or adding app collection. `docs/evaluation-baseline.md` preserves the recorded Task 6 results, explains live synthetic review and provides a rubric/results table. Task 8 makes no live model calls.

All seven required checks passed after these changes, along with access, usage, Google sign-in, practical-print and real PostgreSQL upgrade/deletion tests. The full planner suite includes the privacy regressions; `node scripts/test-privacy.mjs` runs them separately against the built frontend. Fictional tests cover remove/keep, all five planner fields, unchanged analytics payloads, one/all deletion, ownership, delayed saves, failed deletion/retry, two-browser refresh, keyboard/axe, narrow layouts and enlarged text. Production account behavior, screen readers and physical printers remain outside these mocked/local checks.

Release validation exposed a mobile check-in click failure when the toolbar wraps taller than its reserved slot. Hiding it alone still allowed docking changes to shift the next radio during a click. Docking now stays stable while the check-in has focus. A taller-toolbar regression reproduced the original failure locally before the correction.

Linux release checks also exposed a dense next-lesson worksheet spilling to a second page. The next-lesson print layout now leaves more room by reducing section gaps and padding only. Type sizes, writing-line heights and complete selected materials stay intact; the original student page layout is unchanged.

Delayed result-reveal callbacks now preserve focus when a teacher has already selected a result control or opened a dialog. A clock-controlled print regression reproduces the previous focus loss and requires the keyboard print action to open its dialog afterward. Shared-copy checks wait for the expanded saved-choice text before asserting its unchanged value.
