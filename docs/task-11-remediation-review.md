# Language Pathway drafting: review candidate

This reconciles #50 from main `c8a83ba`, preserving main's Grades 1–12, private
sharing, reviewed export topics, sentence-frame selection, phone printing,
account deletion, survey and return-visit behavior, and security dependency
updates. It is a non-production review candidate. The original #50 branch is
preserved. No preview flag or deployed service was changed.

## Teacher flow and allowance

Teachers review locally extracted curriculum text, receive planning questions,
choose or write answers, and review an editable draft before saving. The manual
editor remains available. Questions and a successful draft use two successful
generations total from the existing allowance. Starting questions requires two
remaining generations; failures use no additional personal allowance. Operational
call/token reservations still count failed attempts against service limits.

A failed draft keeps questions and answers in page memory and retries only the
draft. A signed continuation expires after two hours and binds the original
setup to the verified account. The server atomically caps draft attempts at
three. Source text and answers are not stored in that receipt or the database.
The UI explains retry and reload behavior and warns before leaving unfinished
work. Reopening unchanged text reuses its questions. Reload recovery is outside
this design; reloading clears source text, answers and the unfinished session.

## Boundaries and compatibility

- Sources are limited to 24,000 characters and 28,000 UTF-8 bytes. Whole-prompt
  admission includes the response schema and room for all five allowed answers
  before questions are charged. Pathway prompts have a 60,000-byte envelope;
  other generators retain 40,000. Existing global cost limits remain enforced.
- Only pathway and account-unit JSON parsers accept the bounded 192 KB transport
  envelope. Oversized pathway requests receive 413; other routes retain their
  existing parser limits and error responses.
- Unit titles, class descriptions, and teacher answers receive privacy/decision
  checks. Browser review covers the source, setup and free-text answers. The
  curriculum remains untrusted context, never an approved curriculum profile.
- Generation validation rejects incomplete/duplicate stages, missing weeks,
  empty essential fields, invalid subtypes, missing attribution and substantial
  source/answer echoes. It preserves the permissive historical/manual editor.
- Optional saved attribution records AI origin, source categories and generated
  adjustment guidance. It survives browser/account reopening and print, without
  source quotes, questions, answers or receipts. Teacher edits change the source
  category to “Your edit.” Missing origin makes no teacher-authorship claim.
- Prompts retain the intellectual goal, student ownership, genuine joint
  construction, separate language-mode evidence, four writing-readiness checks,
  and observable evidence for fading or changing support. A stage/week does not
  establish readiness. Stored categories are review pointers, not citations.
- Local readers limit file count, individual/aggregate bytes, expanded DOCX XML,
  image pixels, PDF/scanned pages and extracted text. Mixed PDFs are read page by
  page, with English OCR where needed. Cancellation cleans up workers/canvases.
  Warnings remain when another file is added and clear with the unit text. OCR
  assets are included only in a flagged/development preview build.

The stage-to-planner handoff, new curriculum-profile activation and production
preview enablement are outside this PR. No raw-document table or account-system
replacement is introduced. The usage store adds only an optional hashed retry
group column/index, using repeated-startup-safe initialization.

## Verification

All cases are fictional, and AI/Google calls are stubbed or intercepted.

- Workspace typecheck, contract regeneration, instructional/feedback/access API
  checks, API build, strict pathway contract tests and bounded-reader tests pass.
- Real HTTP plus throwaway localhost PostgreSQL tests cover accepted character
  and byte boundaries, JSON escaping, dense saves, 413 errors, privacy admission,
  provider failure, invalid output, retry, two-success accounting, insufficient
  starting allowance and the durable three-attempt cap. Tests inspect actual
  saved JSON and captured HTTP/usage logs for source, answer and token markers.
- PostgreSQL pathway/settings/shares/weekly suites pass: repeated startup,
  historical records, ownership, save/reload, unlinking, delete-all and account
  deletion remain covered.
- Flagged browser checks pass for DOCX/text/PDF/photos, mixed-PDF OCR and retained
  warnings, both privacy reviews, sign-in, failure/retry without new questions,
  leave/cancel warnings, save/reopen attribution, queued-save deletion ordering,
  two-browser retrieval, blocked storage, keyboard/axe and 320 px/200% text.
- Template/capacity pathways remain one page. A dense generated fixture continues
  onto additional pages; PDF text extraction confirms every stage's complete
  focus and both frame endings, AI attribution and source categories. CI uploads
  the fictional review PDFs/screenshots.
- Default builds omit preview HTML and OCR assets. Existing planner, print
  (Chromium/WebKit), sharing, home-language, welcome-back, survey, Google-button
  and practical-print regressions pass. Existing non-fatal build warnings remain.

No new live AI calls were made. Earlier fictional drafts recovered from December
28 are historical evidence only. Current live-output quality, real production
sign-in/cross-device access and native physical printing remain unverified;
teacher/live-output review requires the owner's separate approval. Contract and
mocked-browser passes do not establish pedagogical quality or classroom impact.
