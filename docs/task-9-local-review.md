# Task 9 local review

December 9, 2026. Branch: `codex/task-9-home-language-plan`. Task 9 implementation and verification. Updated from main after PR #42 merged; the Task 9 pull request remains unmerged and no deployment was performed.

## Changed behavior

- An optional vocabulary/preview bridge is available below vocabulary for Intensive and High support only. Other or missing support levels show no button. Shared plans require **Save my copy** first.
- Six common language toggles and an optional short Other field allow up to three languages. The teacher supplies the languages; Scaffold does not infer them. Preferences are device-only and tolerate unavailable storage.
- The bounded endpoint uses the existing authentication, idempotency, timeout, spend and generation allowances. Requests contain only goal, grade, vocabulary and explicit language choices; access authorization is excluded from the model prompt. Limits: 12 vocabulary entries (80 characters each), a 1,200-character goal, three 40-character language labels. No source text, learner observations, student names or sentence frames are requested.
- Response validation checks exact requested languages and vocabulary order, two preview entries, bounded text, and uncertainty instead of guessed output. The prompt explicitly prohibits invented settings, texts, characters and examples; a limited multilingual check rejects common text types not named in the goal. Prompt instructions forbid full-lesson/source/answer/frame translation and require plain reasons. Translation accuracy, real cognates and the quality of the preview still need speaker/teacher review.
- A fixed partner move and an observable fading cue preserve the English task. Adding the bridge leaves all original lesson fields and English sentence frames identical.
- Optional `lesson.homeLanguageBridge` is preserved in browser saves, account JSON, shared links and full-plan copy. Signed-in additions automatically queue an account save; failed saves remain locally available and use the existing retry action. Optional `studentMaterialsLanguage` metadata is also saved with new plans. Spanish plans hide Spanish in the picker and show the requested notice; remembered Spanish selections are filtered and Other cannot re-add the same label. The picker uses Chinese (Simplified), including normalization of historical Mandarin choices. No schema migration, language analytics or research collection was added.
- Teacher print includes the bridge after vocabulary. Separate half-page desk-card sections use readable type and continue onto more halves for longer lists. Arabic is RTL; Arabic/CJK use local font fallbacks. English student print stays unchanged.

## Credential and database handling

`.env` and `.env.*` were added to `.gitignore` before starting the API. The user-designated `scaffold-dev-openai` Keychain item was supplied as `OPENAI_API_KEY` only to the local API command. No credential value was printed, logged, saved in a file or committed. Shell profiles were not changed. Inherited alternate OpenAI keys/base URLs were excluded from that API command.

Neither database variable was initially set. The API was explicitly given the isolated local database, and a connection check returned:

```text
scaffold_usage_test|127.0.0.1|55437
```

Database regression tests use this local test database and isolated schemas. No production database or Render setting was used. The API was stopped after the live probes, and the isolated PostgreSQL instance was stopped after database checks.

## Local checks

The required checks and the additional bridge/database/access checks were run from `app/`:

```text
pnpm run typecheck
pnpm --filter @workspace/api-server run test:instructional
pnpm --filter @workspace/api-server run test:feedback
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/speak-your-lesson run build
pnpm run test:planner-feedback
pnpm run test:print-view
pnpm run test:home-language
TEST_DATABASE_URL=<isolated localhost test database> pnpm --filter @workspace/api-server run test:settings:db
TEST_DATABASE_URL=<isolated localhost test database> pnpm --filter @workspace/api-server run test:usage
pnpm --filter @workspace/api-server run test:access
git diff --check
```

All listed local checks passed. The browser checks intercept all API traffic with fictional responses. They exercise both eligible levels, all other levels and missing support, three-language limits, custom languages, failure/retry, account saves, copy/share/browser persistence, unchanged original fields, Arabic RTL, half-page cards, student-print isolation, axe checks, 320px reflow and 200% text. The database check covers the idempotent existing upgrade, legacy rows/settings, and optional bridge save/reload. Mocked checks do not establish live instructional or translation quality.

Builds emit existing sourcemap-location, large-chunk and Node deprecation warnings while exiting successfully. Early bridge-test runs exposed a saved-plan selector issue, a selected-toggle accessible-name issue and missing onboarding suppression in old-plan test contexts. Those were corrected and the suite rerun. A maximum-length Chinese card check also found 15px of overflow; long phrases now use fewer cards per half, and all Arabic, Chinese and Korean boundary checks pass with no overflow. Print inspection also caught and corrected an avoidable spill page after the two-language bridge.

## Live model review

Two requests using only the fictional fixture inputs were sent to the local API with the designated development credential. Both failed before yielding a bridge:

```text
plants-spanish-arabic: HTTP 503, 1886 ms
{"code":"provider_credentials"}
narrative-mandarin: HTTP 503, 257 ms
{"code":"provider_credentials"}
```

The existing error mapping uses this code for upstream HTTP 401 or 403; it does not distinguish an invalid credential from project/model access restrictions. No production credential was tried. After the development credential was fixed, both original requests returned HTTP 200 (Spanish/Arabic: 9,194 ms; Mandarin: 5,324 ms). The Spanish preview introduced “from a story,” which was not supplied; this prompted the grounding fix below. These are fictional development checks, not research results.

### Grounding fix live rerun

Exactly one request of the Spanish/Arabic plants fixture was rerun after the prompt and validator fixes, using the same Keychain development credential and isolated local database:

```text
plants-spanish-arabic: HTTP 200, 8528 ms
Spanish preview:
Vas a observar dos plántulas ficticias y decir lo que notas.
Piensa qué necesitan las plantas para crecer y usa tus observaciones para explicarlo.
```

The Arabic preview also stays with the two fictional seedlings and observations. Each language has the four requested vocabulary translations and two preview sentences; neither invents a text, character or setting or completes the task. The observe/observar cognate is appropriate. Speaker review remains required. The API was stopped after the single rerun.

## Share-link size

A synthetic boundary plan fills the bridge text fields to their contract limits: three languages (Spanish, Arabic and Chinese (Simplified)), 12 vocabulary entries per language, 80-character source entries, 100-character translations, two 240-character preview entries, and maximum-length why/cognate/teacher/fading fields. This is size-test data, not a translation example.

```text
Compressed encoded snapshot:   18,750 characters
Uncompressed encoded snapshot: 31,216 characters
Existing encoded-load limit:  100,000 characters
```

The maximum-field bridge fits with the prepared base plan in either mode. Existing lesson text can make a full snapshot larger: a synthetic long plan exceeds the limit and is rejected before any share URL is offered. The real Share dialog was checked to show a warning, with no link field or Copy link action. The same limit is shared by encoding and decoding.

## Review artifacts

Ignored local artifacts are in `test-results/home-language/`: screen captures, teacher/student PDFs, layout metrics and the historical failed probes, successful reruns and share-size metrics. The stored fixture translations are illustrative and still require a speaker to check. Arabic shaping, RTL placement and Chinese characters were visually inspected in rendered PDFs on macOS; native printer and other-platform font rendering remain manual checks.

## Integration with main after PR #42

Merged `origin/main` at `f5145f3`, which contains the privacy release. The only textual conflict was the API instructional test command; it now runs both privacy and home-language tests. Generated clients were regenerated from the merged OpenAPI source. The home-language browser suite also runs in the existing GitHub Actions regression workflow. Local checks cover the combined name-review, account deletion, bridge saving, print and legacy-plan behavior.

## Korean example review

A requested fictional Grade 2 plants/Korean generation initially returned HTTP 503 with `invalid_model_output` (4,618 ms). While investigating, a regression confirmed that the Korean word “이야기” can mean ordinary discussion as well as a story. The text-type guard now checks story-reading/book context instead of rejecting all discussion wording. Tests accept talking about plant observations and still reject reading an unprovided story. Native-speaker review of the resulting example remains pending.

After the validator correction, the Korean plants request returned HTTP 200 in 8,378 ms. It translated plant/root/water/observe as 식물/뿌리/물/관찰하다 and returned a two-sentence preview about observing two seedlings and explaining plant needs. A PDF with the exact live output and desk cards is available locally for native-speaker review.
