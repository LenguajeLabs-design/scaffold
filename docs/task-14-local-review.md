# Grades 1–12 local review

All examples and browser responses are fictional. No live model calls were made.

## Copy inventory

Searched the frontend source, public assets/pages, HTML entry, site metadata and shared privacy policy for elementary-only and Grades 1–5 claims (including primary-school and written-out range variants).

| Location | Finding | Change |
| --- | --- | --- |
| Frontend, public pages/assets, site metadata and privacy text | No wording limiting Scaffold to elementary or Grades 1–5 | None; homepage unchanged |
| `artifacts/api-server/src/services/prompts.ts` | Three elementary-only phrases in lesson system/user and Copilot system prompts | K–12 wording at the selected grade |
| `README.md` | Product described as for elementary teachers | Teachers supporting multilingual learners in Grades 1–12 |
| `replit.md` | Elementary-teacher purpose and two Grade 1–5 dropdown descriptions | Grades 1–12 |
| Two historical `attached_assets/Pasted-Build-*.txt` briefs | Original elementary-only prompt requests | Unchanged historical material |

Existing Grade 4/5 examples, the sample lesson and the Grade 5 pathway pilot still describe their actual content and were kept.

## Compatibility and checks

Only the three requested grade enums changed in OpenAPI. Clients regenerated with `pnpm --filter @workspace/api-spec run codegen`. Saved grade fields remain free text; no migration.

`test:instructional` covers all three request schemas accepting Grades 1–12 and rejecting Grade 13, Grade 0 and K. Lesson and Copilot prompts have one correct band line (at most 35 words), preserve the Grade 4/5 guidance, include the age/content rule, and retain the readiness rule. Scope tests distinguish curriculum uses from decisions about learners and preserve existing private-information and decision blocks. Diagnosing a disability or developmental condition (for example dyslexia, ADHD, autism or a learning disorder) is refused whoever it names, so requests about a child or an unnamed person are still blocked; curriculum uses such as how doctors diagnose illnesses remain allowed. The mocked bridge route accepts Grades 6–12.

`test:planner-feedback` includes keyboard grade selection, unchanged Grade 3 defaults, legacy Grade 1–5 and fictional Grade 9 saved/shared open/copy/teacher-print/student-print equivalence, Grade 9 restoration after reload, and Grade 6–12 bridge additions at Intensive/High support. Older lesson content is checked for unchanged storage; bridge additions preserve all other lesson content.

The three new instructional scenarios have review criteria, not observed model-quality results. Human review of live output remains outstanding because this task prohibits live model calls.

## Results (December 19, 2026)

| Command | Result |
| --- | --- |
| `pnpm --filter @workspace/api-spec run codegen` | Passed |
| `pnpm run typecheck` | Passed |
| `pnpm --filter @workspace/api-server run test:instructional` | Passed; 16 fictional scenarios, grade/prompt/scope contracts and mocked bridge route |
| `pnpm --filter @workspace/api-server run test:feedback` | Passed |
| `pnpm --filter @workspace/api-server run build` | Passed |
| `pnpm --filter @workspace/speak-your-lesson run build` | Passed with the build diagnostics below |
| `pnpm run test:planner-feedback` | Blocked in the Codex sandbox; rerun outside it by Claude on December 19: passed, including the added saved/shared grade compatibility checks |
| `pnpm run test:print-view` | Blocked in the Codex sandbox; rerun outside it: passed, student pages one page |
| `pnpm run test:home-language` | Browser phase blocked in the Codex sandbox; rerun outside it: passed |
| `pnpm --filter @workspace/api-server run test:access` | Passed |
| `pnpm --filter @workspace/api-server run test:pathways` | Passed |
| `git diff --check` and syntax checks for new test modules | Passed |

All three browser commands exited 1 with this failure output:

```text
node:events:505
    throw er; // Unhandled 'error' event
    ^

Error: listen EPERM: operation not permitted 127.0.0.1
    at Server.setupListenHandle [as _listen2] (node:net:2368:21)
    at listenInCluster (node:net:2499:12)
    at node:net:2728:7
    at process.processTicksAndRejections (node:internal/process/task_queues:90:21)
Emitted 'error' event on Server instance at:
    at emitErrorNT (node:net:2478:8)
    at process.processTicksAndRejections (node:internal/process/task_queues:90:21) {
  code: 'EPERM',
  errno: -1,
  syscall: 'listen',
  address: '127.0.0.1'
}

Node.js v26.10.0
ELIFECYCLE Command failed with exit code 1.
```

The sandbox denies the local test server's loopback listener. Elevated reruns were requested for each command; all three were rejected with `Rejected("approval request failed")`. Browser compatibility and print assertions therefore remain unverified here and must be run by the owner in an environment allowing the local server and Chromium. Claude reran all three outside the sandbox on December 19, after a fresh frontend build; all passed.

Frontend build diagnostics (exit 0): Node emitted `[DEP0205] DeprecationWarning: module.register() is deprecated`. Vite reported `Error when using sourcemap for reporting an error: Can't resolve original location of error.` for `tooltip.tsx`, `select.tsx`, `sheet.tsx`, `dropdown-menu.tsx` and `label.tsx`, and warned that some chunks exceed 500 kB. Public-route generation completed successfully.

No branch operations, commits, push, merge, deploy, live generation, migration, login, database or analytics changes were made.
