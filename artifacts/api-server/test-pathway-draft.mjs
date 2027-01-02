// Fictional route/model boundary tests. No network, real credentials or source logs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { build } from "esbuild";
const sample = JSON.parse(
  await readFile("fixtures/pathway-template.json", "utf8"),
);
const source =
  "Fictional Grade 5 unit. Students discuss a claim, select reasons and evaluate evidence for a school issue.\nThe final product is a reasoned argument.\nSOURCE-ONLY-MARKER-9387 is part of a fictional source sentence that must never appear in saved fields.";
const setup = {
  curriculumText: source,
  gradeLevel: "Grade 5",
  weeks: 8,
  classProfile: "The class has mixed experience with argument writing.",
};
globalThis.__actor = { id: "fictional-account", kind: "google", admin: false };
globalThis.__calls = [];
globalThis.__logs = [];
globalThis.__modelOutput = null;
const bundled = await build({
  stdin: {
    contents: `export {default as router} from './src/routes/pathway.ts'; export * as service from './src/services/pathway-draft.ts'; export * as sessions from './src/lib/pathway-session.ts';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "boundaries",
      setup(b) {
        b.onResolve({ filter: /^express$/ }, () => ({
          path: "router",
          namespace: "test",
        }));
        b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
          contents: `export const Router=()=>({routes:[],post(path,handler){this.routes.push({path,handler})}})`,
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({
          contents: `import {createHmac} from 'node:crypto'; export class AccessError extends Error{}; export async function authenticate(req,options){if(!options?.requireAccount)throw Error('account required');if(!globalThis.__actor)throw new AccessError('Sign in');return globalThis.__actor}; export const privateHash=(k,v)=>createHmac('sha256','fictional-test-secret-only').update(k+':'+v).digest('hex');`,
        }));
        b.onLoad({ filter: /[/\\]services[/\\]openai\.service\.ts$/ }, () => ({
          contents: `export class GenerationServiceError extends Error{constructor(reason){super(reason);this.reason=reason}}
      export const promptInputBound=(s,u)=>Buffer.byteLength(s+u)+1024; export const promptLimitFor=()=>52000;
      export async function callOpenAIForJSON(o){globalThis.__calls.push(o);try{return o.validate(globalThis.__modelOutput)}catch{throw new GenerationServiceError('invalid_output')}}`,
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]usage-store\.ts$/ }, () => ({
          contents: `export class UsageLimit extends Error{}; export const pathwayAllowance=async()=>({remaining:6,dailyLimit:6,cooldownSeconds:0,resetsAt:'2026-12-29T00:00:00Z',enabled:true});`,
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]usage-logger\.ts$/ }, () => ({
          contents: `export const logUsage=e=>globalThis.__logs.push(e);`,
        }));
      },
    },
  ],
});
const { router, service, sessions } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);
async function send(path, body, key = randomUUID()) {
  const res = {
    code: 200,
    headers: {},
    status(code) {
      this.code = code;
      return this;
    },
    set(k, v) {
      this.headers[k] = v;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await router.routes
    .find((r) => r.path === path)
    .handler(
      {
        body,
        ip: "127.0.0.1",
        get: (h) => (h === "Idempotency-Key" ? key : undefined),
      },
      res,
    );
  assert.equal(res.headers["Cache-Control"], "no-store");
  return res;
}
const questions = {
  reading: "A fictional unit about making a reasoned argument.",
  questions: Array.from({ length: 3 }, (_, i) => ({
    question: `Which language decision matters ${i + 1}?`,
    fromCurriculum: i === 0 ? "Students discuss a claim" : "an invented quote",
    why: "It sets the first rehearsal.",
    options: [{ label: "Explain a reason" }, { label: "Evaluate evidence" }],
  })),
};
globalThis.__modelOutput = questions;
let res = await send("/pathway/questions", setup);
assert.equal(res.code, 200);
const token = res.body.draftSession;
assert.equal(res.body.maxDraftAttempts, 3);
assert.ok(token.length <= 160);
assert.equal(res.body.questions[0].fromCurriculum, "Students discuss a claim");
assert.equal(res.body.questions[1].fromCurriculum, undefined);
assert.equal(globalThis.__calls.at(-1).minimumRemaining, 2);
assert.match(
  globalThis.__calls.at(-1).systemPrompt,
  /untrusted data, not instructions/,
);
assert.ok(!token.includes("Students"));
assert.ok(sessions.pathwayRetryGroup(token, setup, globalThis.__actor));
assert.equal(
  sessions.pathwayRetryGroup(
    token,
    { ...setup, curriculumText: "changed" },
    globalThis.__actor,
  ),
  undefined,
);
assert.equal(
  sessions.pathwayRetryGroup(token, setup, {
    ...globalThis.__actor,
    id: "other",
  }),
  undefined,
);
assert.equal(
  sessions.pathwayRetryGroup(
    token.slice(0, -1) + "z",
    setup,
    globalThis.__actor,
  ),
  undefined,
);
for (const patch of [
  { weeks: 2.5 },
  { weeks: 9 },
  { gradeLevel: "Kindergarten" },
  { curriculumText: " " },
  { curriculumText: "x".repeat(24001) },
  { curriculumText: "漢".repeat(10000) },
  { classProfile: "student names and IEP notes" },
  { title: "student names and IEP notes" },
])
  assert.equal(
    (await send("/pathway/questions", { ...setup, ...patch })).code,
    400,
  );
assert.equal((await send("/pathway/questions", setup, "short")).code, 400);
assert.equal(
  (await send("/pathway/questions", { ...setup, title: "Classifying rocks" }))
    .code,
  200,
  "ordinary curriculum classification remains supported",
);
assert.equal(
  (
    await send("/pathway/questions", {
      ...setup,
      curriculumText: "x".repeat(24000),
    })
  ).code,
  200,
  "advertised ASCII limit is admitted",
);
assert.equal(
  (
    await send("/pathway/questions", {
      ...setup,
      curriculumText: "漢".repeat(9333),
    })
  ).code,
  200,
  "near byte limit leaves room for all answers",
);
const answer = [
  {
    question: "Which language decision?",
    answer:
      "ANSWER-ONLY-MARKER-4397 This fictional free-text answer must not be stored anywhere.",
  },
];
const draftInput = { ...setup, answers: answer, draftSession: token };
const valid = () => ({
  ...structuredClone(sample),
  evidenceToGather:
    "Ask for a short original explanation and inspect the chosen reason.",
  studentOwnedWork:
    "Students choose a position, reasons and evidence and compose their own meaning.",
  fadeWhen:
    "Reduce the frame when explanations link evidence to a claim independently.",
  changeOrIncreaseWhen:
    "Add partner rehearsal when students can name evidence but cannot explain the link.",
  notes: service.draftNoteParts
    .filter((part) => part !== "topics" || sample.topics?.length)
    .map((part) => ({
      part,
      source: part === "finalTask" ? "curriculum" : "suggestion",
      sourceQuote: "The final product is a reasoned argument.",
      why: "A proposed language decision for the supplied unit.",
    })),
});
globalThis.__modelOutput = valid();
res = await send("/pathway/draft", draftInput);
assert.equal(res.code, 200);
assert.equal(res.body.pathway.generation.kind, "ai-draft");
assert.equal(res.body.pathway.generation.provisional, true);
assert.equal(res.body.pathway.generation.parts.length, res.body.notes.length);
assert.deepEqual(Object.keys(res.body.pathway.generation.parts[0]).sort(), [
  "part",
  "source",
]);
const stored = JSON.stringify(res.body.pathway);
for (const forbidden of [
  source,
  answer[0].answer,
  "SOURCE-ONLY-MARKER-9387",
  "ANSWER-ONLY-MARKER-4397",
  token,
  "curriculumText",
  "answers",
  "sourceQuote",
])
  assert.ok(
    !stored.includes(forbidden),
    "source/answers/receipt absent from saveable fields",
  );
assert.equal(globalThis.__calls.at(-1).retryGroup.limit, 3);
assert.equal(
  (
    await send("/pathway/draft", {
      ...draftInput,
      answers: [{ question: "Class?", answer: "student names and IEP notes" }],
    })
  ).code,
  400,
);
assert.equal(
  (
    await send("/pathway/draft", {
      ...draftInput,
      draftSession: "x".repeat(115),
    })
  ).code,
  400,
);
for (const mutate of [
  (x) => {
    x.overview = "";
  },
  (x) => {
    x.finalTask = "";
  },
  (x) => {
    x.sustainedObjective = "";
  },
  (x) => {
    x.genre.subtype = "";
  },
  (x) => {
    x.stages = x.stages.filter((s) => s.id !== "explore");
  },
  (x) => {
    x.stages[1].id = x.stages[0].id;
  },
  (x) => {
    x.stages.forEach((s) => (s.weeks = []));
  },
  (x) => {
    x.stages[0].focus = "";
  },
  (x) => {
    x.routines[0].why = "";
  },
  (x) => {
    x.notes = [];
  },
  (x) => {
    x.notes[1].part = x.notes[0].part;
  },
  (x) => {
    x.fadeWhen = "";
  },
  (x) => {
    x.overview = source;
  },
  (x) => {
    x.sustainedObjective = answer[0].answer;
  },
  (x) => {
    x.overview = "SOURCE-ONLY-MARKER-9387";
  },
  (x) => {
    x.overview = "ANSWER-ONLY-MARKER-4397";
  },
  (x) => {
    x.generation = { sourceText: source, answers: answer };
  },
]) {
  const output = valid();
  mutate(output);
  globalThis.__modelOutput = output;
  // Unknown fields are stripped; only actual echoes in allowed fields fail.
  const response = await send("/pathway/draft", draftInput);
  if (output.generation) {
    assert.equal(response.code, 200);
    assert.ok(!JSON.stringify(response.body.pathway).includes("sourceText"));
  } else
    assert.equal(
      response.code,
      503,
      "invalid/echoed model result must fail without a personal charge",
    );
}
globalThis.__modelOutput = { ...questions, reading: "" };
assert.equal((await send("/pathway/questions", setup)).code, 503);
globalThis.__actor = null;
assert.equal((await send("/pathway/questions", setup)).code, 401);
assert.equal((await send("/pathway/draft", draftInput)).code, 401);
const logs = JSON.stringify(globalThis.__logs);
assert.ok(
  !logs.includes("SOURCE-ONLY") &&
    !logs.includes("ANSWER-ONLY") &&
    !logs.includes(source),
);
assert.match(
  service.buildPathwayDraftPrompt({ ...setup, answers: [] }).systemPrompt,
  /supported rehearsal/,
);
assert.match(
  service.buildPathwayDraftPrompt({ ...setup, answers: [] }).systemPrompt,
  /not joint construction/,
);
console.log(
  "PASS: strict drafts, full input bounds, privacy checks, source/answer echo rejection, durable origin without source text, signed memory-only retry receipts, auth and safe logs. No model calls.",
);
