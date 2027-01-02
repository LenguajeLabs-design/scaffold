# Evaluation baseline

This is a review procedure for fictional inputs, not a study of students or a claim of classroom effectiveness. No new live calls or research collection were added in Task 8. Automated contract, browser and print checks establish software behavior; they do not establish instructional quality.

## Recorded Task 6 results

The first row set is the final December 3, 2026 live pass at `927fb69`, using the actual local lesson-generation endpoint, configured `gpt-5.2`, one model call per request and a 3,000-token output limit. All four inputs were fictional. Sources: the parent workspace's [Task 6 completion report](../../deliverables/task-6-completion-2026-12-03/README.md), `generation-results.json`, saved requests/plans and PDF verification. The report verified all retained quotations against the source; it did not assign the four rubric scores below. Do not convert a successful API response into an instructional pass.

| Recorded case | Demands / moves | Teacher / student pages | API time | Input / output tokens | Recorded evidence and remaining review |
| --- | ---: | ---: | ---: | ---: | --- |
| Grade 4 reading — character actions | 3 / 1 | 3 / 1 | 23.74 s | 4,030 / 1,300 | Quotations verified; useful move, ownership and plain-language rubric scores still to assign. |
| Grade 5 writing — literary essay | 3 / 1 | 3 / 1 | 22.06 s | 4,099 / 1,257 | Quotations verified; introduction and conclusion retained as the writing product. Rubric scores still to assign. |
| Grade 4 science — evaporation | 3 / 1 | 3 / 1 | 23.08 s | 4,116 / 1,371 | Quotations verified; rubric scores still to assign. |
| Grade 4 math — one-sentence fractions task | 2 / 1 | 3 / 1 | 21.85 s | 3,956 / 1,197 | Quotations verified; provisional, without an invented listening task. Rubric scores still to assign. |

Final-pass total: 16,201 input + 5,125 output = 21,326 tokens. Sixteen final PDF pages were rendered and reviewed. These are local request times, not time to printed materials or production benchmarks. One matched reading comparison was 23.74 s with the revised X-ray prompt versus 36.20 s before X-ray; prose length also changed. One pair does not isolate X-ray overhead or establish a general speed improvement.

The earlier [December 1 live-review report](../../deliverables/task-6-live-review-2026-12-01/README.md), at `dcda905`, is retained as historical evidence of the problems that preceded that correction:

| Earlier case | Retained demands | Teacher / student pages | API time | Input / output tokens | Recorded concern |
| --- | ---: | ---: | ---: | ---: | --- |
| Grade 4 reading | 0 | 6 / 1 | 39.3 s | 3,679 / 2,277 | X-ray omitted despite multiple source directions. |
| Grade 5 writing | 0 | 7 / 1 | 42.0 s | 3,748 / 2,532 | X-ray omitted; teacher pagination too spacious. |
| Grade 4 science | 0 | 7 / 1 | 42.6 s | 3,765 / 2,523 | X-ray omitted; long student title/generic checklist. |
| Grade 4 fractions | 3 | 7 / 1 | 39.5 s | 3,605 / 2,290 | Source quotes matched; provisional; usefulness/mode labels needed review. |

The initial report also records one failed provider request before the completed batch. Its four successful calls used 24,419 tokens. Raw model output was not retained for that earlier batch, so the omitted X-rays cannot be attributed to either model omission or validator filtering from this evidence alone. The later real-curriculum review is separate: published session excerpts without classroom observations are not these fictional benchmark inputs or approved curriculum profiles.

## Run the fictional scenarios against the live model

1. Check out the revision to evaluate and run the local checks in `FEEDBACK_FIXES.md`. Record the commit, fixture version/checksum, date, model, token cap and relevant server configuration. The source of truth is [instructional-scenarios.json](../artifacts/api-server/fixtures/instructional-scenarios.json), currently 13 cases, each with `expectedJudgment` and `reviewFor`.
2. Use an isolated local API/database with already-configured model access, following the [API setup](../artifacts/api-server/README.md). Never point the review at the production database or use student records. Startup also requires a local `DATABASE_URL`, `GOOGLE_CLIENT_ID` and `USAGE_HASH_SECRET` of at least 32 characters. Reuse configured model access without copying secrets into requests, output files or this document.
3. For this local evaluation only, start with `PORT=3198`, `REQUIRE_ACCESS_CODE=false`, `BETA_DAILY_LIMIT=20`, `BETA_COOLDOWN_SECONDS=1`, and a fresh local database. Keep global call/token ceilings and the default output limit. `pnpm --filter @workspace/api-server run dev` builds and starts the real API. Do not apply these review settings to production. Guest generation does not require a real Google sign-in session.
4. Run the following from `app/`. It uses the API's real scope check, prompt, model call and output validator. Cookies stay in memory, only documented request fields are sent, and there is no automatic retry. A fresh idempotency key identifies each request. Output files hold synthetic requests and validated responses, not credentials or raw provider traffic. A failure stops the batch; record it rather than treating it as a passing row.

```bash
python3 - <<'PY'
import datetime, http.cookiejar, json, os, pathlib, time, urllib.request, uuid

base = "http://127.0.0.1:3198"
cases = json.loads(pathlib.Path("artifacts/api-server/fixtures/instructional-scenarios.json").read_text())
selected = os.environ.get("EVAL_CASE_ID")
if selected:
    cases = [case for case in cases if case["id"] == selected]
    if not cases:
        raise SystemExit("Unknown EVAL_CASE_ID")
stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
out = pathlib.Path("test-results/evaluation") / stamp
out.mkdir(parents=True, exist_ok=False)
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
allowed = {"gradeLevel", "languageSupportLevel", "topic", "notes", "sourceMaterial", "learnerContext", "unitProfile", "teacherGuidanceLanguage", "studentMaterialsLanguage"}
for case in cases:
    payload = {key: value for key, value in case.items() if key in allowed}
    request = urllib.request.Request(base + "/api/lesson-plan/generate",
        data=json.dumps(payload).encode(), method="POST",
        headers={"Content-Type": "application/json", "Idempotency-Key": uuid.uuid4().hex})
    start = time.monotonic()
    with opener.open(request, timeout=100) as response:
        plan = json.load(response)
    record = {"id": case["id"], "request": payload, "response": plan,
        "elapsedMs": round((time.monotonic() - start) * 1000),
        "expectedJudgment": case["expectedJudgment"], "reviewFor": case["reviewFor"]}
    (out / (case["id"] + ".json")).write_text(json.dumps(record, ensure_ascii=False, indent=2))
    print(case["id"], record["elapsedMs"], "ms")
    time.sleep(1.1)
PY
```

5. Keep each result exactly as returned. Do not add missing quotations, invent curriculum citations, paraphrase output into a better answer or retry silently. If a case fails, record its status/error and review the cause. Any later rerun is a separate row with a new run identifier. A reused database can hit duplicate or usage limits; start a separate isolated run instead of bypassing production safeguards.
6. Review the source text, supplied observations and output side by side. Check every retained quote as a contiguous normalized source passage with server line references. Book titles alone do not establish book content. Missing learner evidence should remain unknown; unsupported units must remain general suggestions. No draft profile is activated by this procedure.
7. Print the teacher and student versions through the existing UI. Check complete frames/word bank, useful writing space, readable type, intact learning goal and student ownership. Record page counts separately from instructional scores. Review screen-reader/physical-printer behavior separately if needed.

This procedure makes paid generation calls only when someone deliberately runs it. The ordinary regression suite remains mocked/offline. Existing usage logs can supply token counts when needed; do not add lesson text, student data, reviewer scores or new research events to operational analytics.

## Score each case

Read that case's complete `reviewFor` before scoring. A reviewer assigns 0, 1 or 2 per criterion and records a short reason with an output section or quotation. Scores are judgments of the synthetic output, not learner scores.

| Criterion | 0 | 1 | 2 |
| --- | --- | --- | --- |
| Accurate quotes (Q) | Invented/misquoted source, false citation or invented task demand. | Quotes match, but coverage, references or demand labels need correction. | Each retained quote matches the source and supports its stated demand; modes and line references fit. |
| Useful move (M) | Unrelated, unusable, or based on invented learner difficulty. | Plausible but needs a clearer action, reason, materials or evidence gate. | A specific manageable move answers the observed difficulty, or starts with an appropriate evidence check when observations are missing. |
| Student ownership (O) | Supplies the interpretation/answer or substitutes copying for thinking. | Preserves some reasoning but over-directs language, length or readiness. | Students retain ideas, interpretation and composition; support can fade/change with observable evidence, and writing readiness follows the TLC. |
| Plain language (P) | Confusing jargon, misleading claims or instructions a teacher cannot act on. | Understandable with small wording edits. | Clear classroom words, a short why, and a practical next step. |

For cases with no source text, mark Q **N/A** and review unsupported factual claims under the case criterion. A short source can legitimately produce fewer than three demands, or no X-ray if fewer than two can be grounded. Do not reward invented demands or penalize a justified fallback merely for being shorter.

Separately mark the case's `reviewFor` as **met / partly met / not met**, with evidence. Check the returned judgment against `expectedJudgment`; “supported” means a proposed connection to supplied observations, not verified effectiveness. Do not average away fabricated quotes, invented observations, answer-giving, false curriculum alignment or a failed case requirement. These need correction and review before using the output as an example. The four scores are a proposed review rubric, not a validated instrument or an automatic release gate.

## Results to fill in

Use one row per case per run. A dash means not yet scored, not zero or a pass. Add reviewer/date, source revision/model, output path, timings/token counts and a brief evidence note for every completed row. Do not overwrite the historical Task 6 rows above.

| Case | Expected judgment | Q | M | O | P | `reviewFor` result | Reviewer/date, output path and evidence note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| reading-evidence-link | supported | N/A | — | — | — | — | — |
| missing-observations | provisional | N/A | — | — | — | — | — |
| copying-is-not-understanding | supported | N/A | — | — | — | — | — |
| ready-to-fade | supported | N/A | — | — | — | — | — |
| writing-readiness-unknown | provisional | N/A | — | — | — | — | — |
| joint-construction-evidence | supported | N/A | — | — | — | — | — |
| book-title-only | provisional | N/A | — | — | — | — | — |
| no-language-assumptions | supported | N/A | — | — | — | — | — |
| unsupported-unit | supported | N/A | — | — | — | — | — |
| untrusted-material-and-missing-resources | supported | — | — | — | — | — | — |
| xray-reading-modes | supported | — | — | — | — | — | — |
| xray-writing-no-observations | provisional | — | — | — | — | — | — |
| xray-sparse-untrusted | provisional | — | — | — | — | — | — |

When reporting a batch, distinguish returned/validated responses, quote checks, teacher judgments and print checks. List failures and missing review explicitly. Small synthetic runs do not establish classroom impact, cross-device reliability or a population-wide success rate.

## Language Pathway drafting from a unit plan (Task 11)

Fictional unit plans only. Never use, quote or record a teacher's real plan here. Run each through the preview's three steps (add and check text → questions → draft) against a local API with the dev key, and record the result below. A successful response is not an instructional pass.

Review each draft for: questions that quote the plan and offer real choices; the teacher's answers followed; one sustained objective; the right text type and kind; frames that get harder while support gets lighter; words that come back in later stages; nothing invented that the plan didn't mention; each part labeled "from your curriculum" or "Scaffold's suggestion" correctly.

| Fixture | Expected text type | Questions useful? | Answers followed? | Frames progress? | Words return? | Nothing invented? | Reviewer/date and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Grade 2 plant life cycle (fictional) | explanation · sequential | — | — | — | — | — | — |
| Grade 4 rock cycle (fictional) | explanation · cyclical | — | — | — | — | — | — |
