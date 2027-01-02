# Leave the sample before planning a real lesson

Base: main at b980416. A failing browser test reproduced the report: after opening
the prepared sample and choosing New plan, a Grade 4 science request about cooling
water showed the sample reading lesson instead. Resetting the form did not clear
the session's demo flag; submission used that flag to replay the prepared plan.

Plan my own lesson clears the demo flag before the form accepts text. The sample's
request bar offers that action rather than a real-request editor, and submission
cannot replay a sample. Landing-page planning actions also leave demo mode. The
original sample materials remain editable, printable and shareable.

The public access-config response now includes the existing generation pause
status. During a known pause, the form is disabled and explains its status before
typing; a draft already under way stays editable but cannot be submitted. The form
stays open while the check is pending or if it fails, because the API can take most
of a minute to wake. The older
sample-only build configuration also announces unavailable live planning rather
than silently handling a real request as a sample. The generation API remains
authoritative if availability changes after the check; failed requests retain
the complete draft and show the existing actionable error. No draft text is added
to storage, URLs, logs or analytics.

Fictional browser tests cover sample entry and refresh, leaving it, direct entry,
refresh after exit, browser back, a distinct cooling-water plan, a failed request
with its draft intact, and unavailable planning before typing (including after
sample exit). An HTTP regression first failed on the missing availability field
and now checks both enabled and paused responses. The new field is optional to
older clients; deploy the compatible API before the frontend for preflight pause
reporting.

Validation: workspace typecheck/build; all API suites and isolated PostgreSQL
usage/settings/pathways/shares/weekly checks; all browser package suites, flagged
pathways, practical print, Chromium/WebKit lesson-results, and a sample-only build
check. No live model calls or production writes.

Sample-only Copilot follow-up: the shared demo-mode change accidentally let
Copilot call its live generation route when VITE_ACCESS_GATE_ENABLED=false.
Copilot now retains its prepared-example mode in that build; the lesson planner
keeps its explicit unavailable state. A browser regression failed first with one
intercepted POST to /api/classroom-copilot/generate. It now checks direct entry
and reload, sample labeling and prepared output, zero generation requests, and
the disabled lesson planner. CI builds and checks this configuration separately
before rebuilding the normal flagged pathway preview. No live model calls.

Phone review: open the sample, tap Plan my own lesson, and submit a fictional
science request. Check that any service error leaves the draft readable and
editable, and that refresh/back do not restore sample behavior.
