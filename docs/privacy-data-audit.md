# Task 8 data-flow and wording audit

Inspected December 8, 2026, before changing privacy wording. Base: `4e6d0ff`. These two lists were shown to the owner in chat before edits. Repository evidence describes application behavior; it does not establish external providers' settings or retention promises.

## Where data went before Task 8

| Destination | Data and behavior | Source |
| --- | --- | --- |
| Browser local storage | Lesson content, title/grade/support/topic, planning diagnosis/evidence, check-in choice/date, lesson timings, pending-settings flag. Copilot stores the original question and generated response. Language preferences, onboarding and return-visit flags also persist. Unfinished planner drafts stay in component memory. | `src/hooks/use-saved-lessons.ts`, `use-saved-copilot-sessions.ts`, `pages/Home.tsx`, `components/OnboardingDialog.tsx` under the frontend |
| Session storage, memory and guest cookie | Bounded campaign tags and beta access-code/UI state use session storage. Google ID tokens are held in memory with expiry. The API sets a signed, host-only guest cookie with a one-year maximum age. | Frontend `lib/analytics.ts`, `lib/auth-session.ts`, `hooks/use-access-code.ts`; API `lib/auth.ts` |
| Account PostgreSQL storage | Verified email, hashed account identifier, marketing opt-in and account timestamps. Saved rows hold lesson JSON and metadata/timestamps; nullable `plan_settings` holds check-in choice/date and lesson timings. Fixed observation choices are temporary UI input. Allowlisted admin reporting includes account emails, opt-in and saved-plan counts. | API `lib/account-store.ts`, `routes/account.ts`, `routes/admin.ts` |
| Shared URLs | Compressed/base64url snapshot of lesson, grade/support/topic, optional unit label, planning diagnosis/evidence, check-in and timings. A recipient can save an independent copy. No server share/revocation record exists. Query text can remain in browser history and reach the frontend host or a service through which someone sends the link. | Frontend `lib/shared-plan.ts`, `pages/Home.tsx` |
| Funnel logs | Controlled events: landing CTA, sample actions, planner start, first useful move, copy/adapt/save, return visit, off-topic redirect, generation, feedback invitation/click and model-text (LinguaFlow) link click. Events use bounded surfaces and campaign slugs; server redirects add a fixed reason. Lesson text and check-in data are not passed to these logs. | Frontend `lib/analytics.ts`; API `routes/events.ts`, `lib/funnel-logger.ts` |
| First-print timing | `first_print_opened`: elapsed milliseconds, teacher/student target and planner surface. Sent without credentials; no campaign, account/plan ID, lesson text or observations. Measures dialog opening, not completed printing. | Frontend `lib/first-print-timing.ts`; API `routes/events.ts` |
| Operational DB/logs and hosting | Hashed actor/network/request/prompt identifiers, allowances, timestamps, outcomes and token/spend totals. Detailed generation rows older than seven days are pruned during admission; aggregate totals and logs have separate retention. HTTP logging serializes request method/path/ID and status, not bodies, auth headers or full queries. Providers still receive network traffic; exact hosting/log/backup retention is not defined here. | API `lib/usage-store.ts`, `usage-logger.ts`, `auth.ts`, `services/openai.service.ts`, `app.ts` |
| OpenAI | System guidance plus submitted grade, support setting, topic, notes, source text, speaking/reading/writing context, optional unit label and output-language choices. Copilot sends its grade/support setting and question. Model output returns through the API. Account email/check-in/timings are not added to prompts, but text entered by the teacher can itself contain personal information. | API `services/prompts.ts`, `services/openai.service.ts`, generation routes |
| Google services and feedback | Google Identity handles sign-in; the API verifies its ID token. Feedback opens `https://forms.gle/Z1mp6eXSXDLXZEND7` in a new tab with `noopener noreferrer`, without appending account or lesson content. Scaffold logs the link click. Google Form questions, email collection, retention and consent settings cannot be established from this repository. | Frontend `components/GoogleSignInButton.tsx`, `components/FeedbackInvitation.tsx`; API `lib/auth.ts` |
| Teacher exports and email contact | Copy sends selected material to the device clipboard; print sends it to the browser's print workflow. Mail links open the user's email app. These actions can create independent copies beyond app deletion. | Frontend `pages/Home.tsx`, `pages/ClassroomCopilot.tsx`, `App.tsx` |

## Wording mismatches found before edits

1. `pages/Legal.tsx` said saved plans remain in the browser unless shared, despite account saving and automatic signed-in saves.
2. `public/privacy.html` omitted account lesson storage, check-in/timing settings, and account deletion limits.
3. Its claim that Scaffold does not collect student names was too absolute: teachers can submit names in free text, which can also be reflected in generated/saved output.
4. Neither policy explained encoded shared snapshots, independent copies or the absence of revocation.
5. Policies did not clearly describe funnel/campaign logs, the separate first-print event, guest cookies or Google Forms.
6. Input reminders asked teachers to omit private information without explaining the browser-only check or the API/OpenAI submission path.
7. The delete dialog promised browser removal only; account plans and `plan_settings` remained saved. Account caches were merged without removing records deleted remotely.
8. Generic retention language did not distinguish seven-day detailed usage cleanup from aggregate totals, operational logs and provider retention. No exact external retention promise is supported.

## Task 8 changes after the audit

- Identifier suggestions and Keep choices are transient browser state. No new endpoint, research event, analytics field or external recipient was added.
- Authenticated DELETE routes remove owned saved rows, including `plan_settings`, with no new schema migration. One/all deletion preserves other accounts and the account profile/usage records. Failed account deletion keeps local content available for retry.
- An optional hashed account ID is returned in the account contract and stored as browser-only `accountOwner` metadata. It marks account copies for reconciliation at the next successful account refresh. This marker is not included in generated lesson requests or shared snapshots. Older unmarked browser-only/independent copies are not remotely revocable.
- Pending saves are ordered with deletion and guarded against recreating deleted local IDs. An account deletion that succeeds but cannot clear browser storage reports that partial outcome.
- About and the built standalone policy use the same `lib/privacy-policy.ts` content. Input reminders explain submission and the limits of detection. The standalone source HTML is updated too.
- Shared links, separate Copilot sessions, printed/copied materials, account profiles, usage records and external survey responses are outside saved-plan deletion. No survey settings were changed; consent text is supplied in `feedback-consent.md` for the owner to add in Google Forms.

## Checks and limits

Fictional tests cover local-only suggestions across all five planner inputs; remove/keep and generation with unresolved suggestions; literary false positives; account-authenticated deletion, ownership and parameter validation; PostgreSQL row/settings removal; failed deletion/retry, delayed saves, two-browser refresh; keyboard/axe, 320/390/1440px and enlarged text. These tests do not establish production sign-in, provider retention, physical-device behavior or accessibility with a screen reader.
