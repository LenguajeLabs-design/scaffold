import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";

async function load(contents, plugins = []) {
  const result = await build({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    plugins,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
  );
}
const {
  matchSourceQuote,
  sanitizeLessonXray,
  validateLessonPlanOutput,
  GenerateLessonPlanBody,
  GenerateLessonPlanResponse,
  SaveAccountLessonBody,
  buildLessonPlanPrompt,
  sample,
} = await load(`
export * from './src/lib/lesson-xray.ts';
export { GenerateLessonPlanBody, GenerateLessonPlanResponse, SaveAccountLessonBody } from '@workspace/api-zod';
export { buildLessonPlanPrompt } from './src/services/prompts.ts';
export { DEMO_LESSON_PLAN as sample } from '../speak-your-lesson/src/data/demo-lesson.ts';`);
const source =
  "Warm-up\r\n\r\nRead “the short passage” and underline one action.\r\nExplain your idea\r\n   to a partner.\r\nWrite an explanation with evidence.";
assert.deepEqual(
  matchSourceQuote(
    source,
    'Read "the short passage" and underline one action.',
  ),
  {
    sourceQuote: "Read “the short passage” and underline one action.",
    lineStart: 3,
    lineEnd: 3,
  },
);
assert.deepEqual(
  matchSourceQuote(source, " Explain your idea to a partner. "),
  { sourceQuote: "Explain your idea to a partner.", lineStart: 4, lineEnd: 5 },
);
assert.equal(matchSourceQuote(source, "Read an invented paragraph."), null);
assert.equal(matchSourceQuote(source, "   "), null);
assert.deepEqual(
  matchSourceQuote("First\rSay ‘because’.\nLast", "Say 'because'."),
  { sourceQuote: "Say ‘because’.", lineStart: 2, lineEnd: 2 },
);
assert.equal(
  matchSourceQuote("Repeated quote.\nRepeated quote.", "Repeated quote.")
    .lineStart,
  1,
);
const demands = [
  {
    id: "read",
    description: "Read and identify an action.",
    modes: ["reading"],
    sourceQuote: 'Read "the short passage" and underline one action.',
    lineStart: 999,
    lineEnd: 999,
  },
  {
    id: "talk",
    description: "Explain an idea to a partner.",
    modes: ["speaking", "listening"],
    sourceQuote: "Explain your idea to a partner.",
  },
  {
    id: "false",
    description: "Compare two authors.",
    modes: ["writing"],
    sourceQuote: "Compare two authors and justify your choice.",
  },
];
const move = {
  action: "Rehearse an explanation before writing.",
  why: "Rehearsal helps students test their own connection.",
  demandIds: ["talk", "false"],
  printables: ["frames", "word_bank", "checklist", "writing_lines"],
};
const raw = { demands, moves: [move, { ...move, demandIds: ["false"] }] };
const verified = sanitizeLessonXray(raw, source);
assert.equal(verified.demands.length, 2);
assert.equal(
  verified.demands[0].lineStart,
  3,
  "model line numbers are ignored",
);
assert.equal(verified.demands[1].lineEnd, 5);
assert.deepEqual(
  verified.moves.map((m) => m.demandIds),
  [["talk"]],
  "orphaned moves and invalid links are pruned",
);
assert.equal(
  sanitizeLessonXray({ ...raw, demands: demands.slice(1) }, source),
  undefined,
);
assert.equal(sanitizeLessonXray(raw, ""), undefined);
assert.equal(
  sanitizeLessonXray(
    { ...raw, moves: [{ ...move, printables: ["simplified_text"] }] },
    source,
  ),
  undefined,
);
assert.equal(
  sanitizeLessonXray({ ...raw, demands: [demands[0], demands[0]] }, source),
  undefined,
  "duplicate IDs do not inflate the count",
);
assert.equal(
  sanitizeLessonXray(
    { ...raw, demands: demands.map((d) => ({ ...d, modes: ["score_1"] })) },
    source,
  ),
  undefined,
);
const plan = validateLessonPlanOutput({ ...sample, lessonXray: raw }, source);
const captured = JSON.parse(
  await readFile(
    new URL("./fixtures/xray-long-move.json", import.meta.url),
    "utf8",
  ),
);
const recovered = validateLessonPlanOutput(
  { ...sample, lessonXray: captured.lessonXray },
  captured.sourceMaterial,
);
assert.ok(
  captured.lessonXray.moves[0].action.length > 180,
  "regression reproduces the live rejection",
);
assert.equal(
  recovered.lessonXray.demands.length,
  3,
  "a complete 188-character move must not hide three verified quotes",
);
assert.equal(
  recovered.lessonXray.moves[0].action,
  captured.lessonXray.moves[0].action,
  "keep the complete action without truncation",
);
assert.equal(
  validateLessonPlanOutput(
    {
      ...sample,
      lessonXray: { ...raw, moves: [{ ...move, action: "x".repeat(301) }] },
    },
    source,
  ).lessonXray,
  undefined,
  "malformed optional data still falls back to the base plan",
);
assert.ok(GenerateLessonPlanResponse.safeParse(plan).success);
assert.deepEqual(
  validateLessonPlanOutput(
    { ...sample, sentenceFrames: [], keyVocabulary: [], lessonXray: raw },
    source,
  ).lessonXray.moves[0].printables,
  ["checklist", "writing_lines"],
  "moves name only materials that the student page actually has",
);
const account = SaveAccountLessonBody.parse({
  id: "11111111-1111-4111-8111-111111111111",
  title: plan.title,
  gradeLevel: "Grade 4",
  languageSupportLevel: "4",
  topic: "Character actions",
  lesson: plan,
});
assert.deepEqual(
  account.lesson.lessonXray,
  plan.lessonXray,
  "account-save validation retains the optional X-ray without a database migration",
);
assert.equal(
  validateLessonPlanOutput(
    { ...sample, lessonXray: { demands: "bad" } },
    source,
  ).lessonXray,
  undefined,
);
assert.deepEqual(
  validateLessonPlanOutput(sample),
  sample,
  "legacy response remains unchanged",
);
assert.throws(() => validateLessonPlanOutput({ lessonXray: raw }, source));

const scenarios = JSON.parse(
  await readFile(
    new URL("./fixtures/instructional-scenarios.json", import.meta.url),
  ),
);
for (const scenario of scenarios.filter((s) => s.id.startsWith("xray-"))) {
  assert.ok(GenerateLessonPlanBody.safeParse(scenario).success);
  const prompt = buildLessonPlanPrompt(scenario);
  assert.ok(prompt.userPrompt.includes(scenario.sourceMaterial));
  assert.ok(
    prompt.userPrompt.includes(JSON.stringify(scenario.learnerContext ?? {})),
  );
  assert.ok(prompt.userPrompt.includes("never teacher observations"));
}
const request = {
  ...scenarios[0],
  learnerContext: {
    speaking: "Can retell orally.",
    reading: "",
    writing: "Stops after a sentence.",
  },
};
assert.ok(GenerateLessonPlanBody.safeParse(request).success);
assert.equal(
  GenerateLessonPlanBody.safeParse({
    ...request,
    learnerContext: { speaking: "x".repeat(301) },
  }).success,
  false,
);

// Exercise the actual HTTP route with authentication and the provider stubbed.
const routerModule = await load(
  "export { default } from './src/routes/lesson-plan.ts';",
  [
    {
      name: "mock-generation-boundary",
      setup(builder) {
        builder.onResolve({ filter: /^express$/ }, () => ({
          path: "express",
          namespace: "router-stub",
        }));
        builder.onLoad({ filter: /.*/, namespace: "router-stub" }, () => ({
          contents:
            "export const Router=()=>({stack:[],post(path,handle){this.stack.push({route:{stack:[{handle}]}})}});",
          loader: "js",
        }));
        builder.onLoad(
          { filter: /[/\\]lib[/\\]generation-error\.ts$/ },
          () => ({
            contents:
              'export const generationErrorCode=()=>"invalid_model_output"; export const sendGenerationError=(res)=>res.status(503).json({error:"invalid output"});',
            loader: "ts",
          }),
        );
        builder.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({
          contents:
            'export const authenticate = async () => ({id:"fictional",admin:true}); export const privateHash=()=>"test";',
          loader: "ts",
        }));
        builder.onLoad(
          { filter: /[/\\]services[/\\]openai\.service\.ts$/ },
          () => ({
            contents:
              "export class GenerationServiceError extends Error {} export const callOpenAIForJSON=async options=>options.validate(globalThis.__xrayResponse);",
            loader: "ts",
          }),
        );
        builder.onLoad({ filter: /[/\\]lib[/\\]logger\.ts$/ }, () => ({
          contents: "export const logger={info(){},warn(){},error(){}};",
          loader: "ts",
        }));
      },
    },
  ],
);
const handle = routerModule.default.stack[0].route.stack[0].handle;
globalThis.__xrayResponse = { ...sample, lessonXray: raw };
async function send(body) {
  const response = {
    statusCode: 200,
    set() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
    },
  };
  await handle(
    {
      body,
      get: () => "fictional-request-id-1234",
      ip: "127.0.0.1",
      app: { get: () => 0 },
    },
    response,
  );
  return response;
}
let response = await send({ ...request, notes: "", sourceMaterial: source });
assert.equal(
  response.statusCode,
  200,
  "pasted lesson works without invented classroom evidence",
);
assert.equal(response.body.lessonXray.demands.length, 2);
globalThis.__xrayResponse = {
  ...sample,
  lessonXray: { ...raw, demands: [demands[0]] },
};
response = await send({ ...request, notes: "", sourceMaterial: source });
assert.equal(response.statusCode, 200);
assert.equal(
  response.body.lessonXray,
  undefined,
  "bad quotes never fail the whole generation",
);
assert.equal(
  (await send({ ...request, notes: "", sourceMaterial: "" })).statusCode,
  400,
);
console.log(
  "PASS: normalized quote matching, server line ranges, pruning/fallback, four modes, bounded learner context, legacy plans and mocked generation route. No model calls.",
);
