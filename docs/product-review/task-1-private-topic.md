# Keep class notes out of the topic

Base: main at b980416. Reproduced before the fix with the browser regression in
`scripts/topic-privacy-checks.mjs`: typing “Students need rehearsal.” filled the
blank focus with “S”, failing the expected empty focus assertion.

The note input, submission fallback, and personal-detail removal handler each
copied notes into the topic. Those paths are removed. A blank submitted focus now
uses “Lesson support”; predefined quick starts also leave the focus alone.

Sharing now shows an editable topic and requires confirmation before creating a
link. LinguaFlow opens a topic review dialog before its outbound link. Both show
the exact outgoing topic, including the neutral fallback for a cleared field.
Every export requires review, including older plans whose topic provenance is
unknown. No saved-plan migration or API change is needed. Existing stored and
embedded share links still open, and class notes remain excluded by default.

The new fictional browser regression covers typing, pasting, editing and clearing
notes; a teacher-entered focus; neutral submission; new plans; old browser saves;
old embedded links; stored links; and NOTE-MARKER-123 exclusion from share
payloads, LinguaFlow URLs and anonymous events. Existing share, keyboard, print,
home-language, check-in and survey tests take the explicit confirmation step.

Validation: full workspace typecheck/build (PORT=5173, BASE_PATH=/), all API suites
including isolated PostgreSQL usage/settings/pathways/shares/weekly-count checks,
all package browser suites including the flagged pathway preview, and practical
print checks. Tests use fictional data and intercepted API responses. No live
model, production save or deployment is involved.

Phone review: replace a topic from an older plan in each export dialog, use the
native share menu, and confirm LinguaFlow opens a new tab with the reviewed topic.
