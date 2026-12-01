# Task 5 accessibility audit

Local work on `codex/task-5-accessibility`, based on Task 4 (`bae0ddb`).

The review covers the homepage, planner, plan results, teacher/student print views, and the dialogs and menus used along that path. Criteria come from the [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/). Automated checks use the [axe-core API](https://github.com/dequelabs/axe-core/blob/develop/doc/API.md), version 4.14.1, installed as a development dependency.

## Fixes

- Added keyboard skip links, a name for the mobile home link, and a label for the main navigation.
- Darkened faint homepage step numbers and labels. Existing section colors, icons, and brand tokens remain in use.
- Fixed homepage reflow at 320 px with 200% text. Buttons can wrap, navigation can use another row, and saved-plan titles and metadata retain usable space. The docked plan toolbar hides when the footer appears so it cannot cover focused footer links.
- Made long dialogs scroll within the viewport, kept their text readable, and enlarged the Recent plans close target. Focus wrapping reveals controls inside scrollable panels. The walkthrough starts on its heading. Mobile dialog spacing preserves enough width for whole words at 200% text, including the print title and reasoning option.
- Reused the existing Radix dialog for the account panel, without changing its authentication callback. Added a valid role to its named Google-button container.
- Restored focus after closing walkthrough, account, share, print, recent-plan, rename, and delete-confirmation dialogs, while preserving deliberate focus moves to new results. Added visible focus indicators to navigation, select options, and menu items.
- Made the background inert while a modal select is open, restoring its previous state when the select closes. Required grade/support selects ignore the native empty change emitted while their options initialize, preserving sample and saved-plan settings.
- Removed the obsolete hidden planner form. Its duplicate controllers registered the same fields and interfered with validation focus. The visible planner and its API payload remain the active path.
- Made Lesson focus genuinely optional in the client. A blank focus is derived from the supplied notes before sending the existing request shape. The required notes field receives validation focus and retains both its guidance and error description. Controls only reference generated help descriptions when that help is mounted.
- Kept each saved-plan button's visible title and metadata in its accessible name.
- Added a main landmark to each isolated print view and corrected the heading depth for supplied phases inside print sections. Newly appearing results do not steal focus from a control the teacher has already reached.
- The release CI run exposed the floating toolbar appearing between mouse-down and mouse-up over Edit expectations. Docking now also respects focused result controls near the bottom of the viewport, preserving both the click and unobscured focus. The practical-print regression exercises that click and the focused goal editor.

## Automated coverage

`pnpm run test:planner-feedback` now runs axe against WCAG 2.0/2.1 A/AA, WCAG 2.2 AA, and best-practice rules. It fails on any serious or critical result and on heading-order findings. There is no findings allowlist.

The checks cover desktop and 320 px layouts, 200% text, validation errors, expanded options, editing, selectors, walkthrough/account/share/print/recent-plan dialogs, saved-plan menus, and teacher/student print media. They also check one exposed H1 per page, reflow, Tab reachability, visible and unobscured focus, focus containment, Escape return, and a keyboard-only mocked create/edit/print path. A supplied phase fixture exercises heading order beyond the prepared sample.

A portalled listbox/menu is audited as a control rather than as a separate document requiring another H1/main. Its surrounding page is scanned in the normal state; background isolation and keyboard movement are checked separately.

The JSON report and failure screenshots are written to the ignored `test-results/feedback/` directory. All generated responses and stored plans used in tests are fictional. No live model calls are made.

The final run scanned 28 states with no axe violations, checked 256 keyboard focus stops, and found no horizontal overflow or clipped controls in eight recorded layouts. Description references and whole words in enlarged dialog headings/labels are also checked. Screenshots were inspected because an overflow-free layout alone can still be too cramped.

Axe retains incomplete contrast checks for gradients/overlapping backgrounds and focus checks for Radix-hidden background elements. Those are recorded, not suppressed or counted as passes. Rendered brand contrast checks and the keyboard focus-containment checks provide additional local evidence; a full assistive-technology review remains necessary.

The existing print regression retains its checks for three-page teacher plans, one-page student worksheets, legacy plans, complete long text, optional reasoning, and timings that can print even when their total differs from the lesson length.

Local checks passed:

- `pnpm run typecheck`
- `pnpm --filter @workspace/api-server run test:instructional`
- `pnpm --filter @workspace/api-server run test:feedback`
- `pnpm --filter @workspace/api-server run build`
- `BASE_PATH=/ VITE_API_BASE_URL=https://api.scaffolded.app pnpm --filter @workspace/speak-your-lesson run build`
- `pnpm run test:planner-feedback`
- `pnpm run test:print-view`
- `pnpm run test:google-sign-in` (mock provider and API)
- `RESULTS_PREVIEW_URL=http://127.0.0.1:5193 node scripts/test-lesson-results.mjs`
- `node scripts/test-practical-print.mjs`

The sample teacher plan remains three pages and the student worksheet one page. The long fixture continues onto six teacher pages without truncation. Copy/edit/share checks, the mocked Google-button behavior, and the existing WebKit regressions pass. Build warnings about chunk size, dependency scanning during prerender shutdown, and sourcemaps do not prevent the build or browser checks from completing.

## Manual review and limits

The local in-app browser was checked with keyboard input at desktop and 320 px: skip navigation, open the prepared sample, edit/close the request, choose a grade, enter/leave plan editing, open print options, toggle the reasoning checkbox, cycle focus, and close with Escape. The sample's Grade 4 and targeted-support presets were checked again after the validation fixes.

200% text is exercised in Playwright by increasing the root font size and inspecting the resulting layouts. Existing WebKit regressions also cover mobile layout and keyboard disclosures.

Not exercised: a VoiceOver/NVDA reading session, the live Google credential flow and provider-rendered iframe, or native printer/Safari print-dialog output. Those require assistive-technology, account, or printer checks outside the local mocked test setup. Chromium PDF generation and print-media semantics are checked locally. These results do not cover every possible generated plan or replace testing with assistive-technology users.

No API, AI prompt, hosting, or deployment changes are part of this task.
