import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const bundled = await build({
  stdin: {
    contents: `export * from './src/services/home-language'; export { GenerateHomeLanguageBridgeBody, GenerateLessonPlanResponse } from '@workspace/api-zod'; export { DEMO_LESSON_PLAN as sample } from '../speak-your-lesson/src/data/demo-lesson';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "no-provider",
      setup(b) {
        b.onLoad({ filter: /[/\\]services[/\\]openai.service\.ts$/ }, () => ({
          contents: "export class GenerationServiceError extends Error {}",
        }));
      },
    },
  ],
});
const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);
const fixtures = JSON.parse(
  await readFile("fixtures/home-language-scenarios.json", "utf8"),
);
for (const fixture of fixtures) {
  const input = api.GenerateHomeLanguageBridgeBody.parse(fixture.input);
  const bridge = api.validateHomeLanguageBridge(fixture.bridge, input);
  assert.deepEqual(bridge, fixture.bridge);
  assert.deepEqual(
    api.GenerateLessonPlanResponse.parse({
      ...api.sample,
      homeLanguageBridge: bridge,
    }).homeLanguageBridge,
    bridge,
    "optional content survives account-save validation",
  );
  const prompt = api.buildHomeLanguagePrompt({
    ...input,
    accessCode: "never-send-to-model",
    sourceMaterial: "never-send-source",
    sentenceFrames: ["never-send-frame"],
  });
  assert.deepEqual(JSON.parse(prompt.userPrompt), fixture.input);
  for (const rule of [
    "Never translate the full lesson, source text, answers, or completed sentence frames",
    "Sentence frames stay in English",
    "Never guess or suggest",
    "one plain English sentence",
    "instead of guessing",
    "Never add settings, texts, characters or examples",
  ])
    assert.ok(prompt.systemPrompt.includes(rule), rule);
}
assert.equal(
  api.GenerateLessonPlanResponse.safeParse(api.sample).success,
  true,
  "legacy response stays valid",
);
assert.equal(
  api.GenerateLessonPlanResponse.parse({
    ...api.sample,
    studentMaterialsLanguage: "es",
  }).studentMaterialsLanguage,
  "es",
);
assert.equal(
  api.GenerateLessonPlanResponse.safeParse({
    ...api.sample,
    studentMaterialsLanguage: "unknown",
  }).success,
  false,
);
const { input, bridge } = fixtures[0];
for (const preview of [
  [
    "Today we will read a story about seedlings.",
    "Observe what the plants need.",
  ],
  [
    "Hoy vas a mirar dos plántulas de un cuento.",
    "Observa lo que necesitan las plantas.",
  ],
  ["ستقرأ قصة عن النباتات.", "لاحظ النباتات."],
  ["我们会读一个关于植物的故事。", "观察植物。"],
  ["오늘은 식물에 관한 이야기를 읽어요.", "식물을 관찰해요."],
]) {
  const ungrounded = structuredClone(bridge);
  ungrounded.languages[0].preview = preview;
  assert.throws(
    () => api.validateHomeLanguageBridge(ungrounded, input),
    "reject a text type absent from the goal",
  );
}
const koreanDiscussion = structuredClone(bridge);
koreanDiscussion.languages = [{ ...koreanDiscussion.languages[0], language: "Korean", preview: ["두 모종을 살펴보고 무엇을 보았는지 이야기해 봐요.", "식물이 자라는 데 무엇이 필요한지 생각해 봐요."] }];
assert.doesNotThrow(() => api.validateHomeLanguageBridge(koreanDiscussion, { ...input, languages: ["Korean"] }), "Korean talk-about wording is not an invented story");
const story = structuredClone(bridge);
story.languages[0].preview = [
  "Read a story about plants.",
  "Use observations to explain your idea.",
];
assert.doesNotThrow(
  () =>
    api.validateHomeLanguageBridge(story, {
      ...input,
      lessonGoal: "Read a story about plants and explain an observation.",
    }),
  "allow a text type explicitly supplied in the goal",
);
for (const patch of [
  { languages: [] },
  { languages: ["A", "B", "C", "D"] },
  { keyVocabulary: [] },
  { keyVocabulary: Array(13).fill("word") },
  { lessonGoal: "x".repeat(1201) },
])
  assert.equal(
    api.GenerateHomeLanguageBridgeBody.safeParse({ ...input, ...patch })
      .success,
    false,
  );
for (const modify of [
  (b) => b.languages.reverse(),
  (b) => b.languages[0].vocabulary.pop(),
  (b) => (b.languages[0].vocabulary[0].english = "answer"),
  (b) => b.languages[0].preview.push("Third sentence."),
]) {
  const bad = structuredClone(bridge);
  modify(bad);
  assert.throws(() => api.validateHomeLanguageBridge(bad, input));
}
// Good translations must not be thrown away over ordinary wording or spacing.
const reading = {
  ...input,
  lessonGoal:
    "Students will explain what a character's actions reveal and support the explanation with evidence from the text.",
};
for (const [language, lessonGoal, preview] of [
  ["Chinese (Simplified)", reading.lessonGoal, ["故事里的人物会做很多事。", "我们会从文章里找证据。"]],
  ["Korean", reading.lessonGoal, ["이야기 속 인물은 여러 행동을 합니다.", "행동은 성격을 보여 줍니다."]],
  ["Spanish", reading.lessonGoal, ["Un personaje de un cuento hace muchas cosas.", "Sus acciones muestran cómo es."]],
  ["French", "Explain causes of a historical event.", ["L'histoire nous aide à comprendre le passé.", "Un événement a plusieurs causes."]],
]) {
  const ordinary = { ...bridge, languages: [{ ...bridge.languages[0], language, preview }] };
  assert.doesNotThrow(
    () => api.validateHomeLanguageBridge(ordinary, { ...input, lessonGoal, languages: [language] }),
    `${language}: ordinary wording is kept`,
  );
}
const untidy = structuredClone(bridge);
untidy.languages[0].vocabulary[0].english = " Plant ";
untidy.languages[0].uncertainty = null;
delete untidy.languages[0].cognateWhy;
const tidied = api.validateHomeLanguageBridge(untidy, input).languages[0];
assert.equal(tidied.vocabulary[0].english, "plant", "the teacher's own spelling is used");
assert.ok(!("uncertainty" in tidied) && !("cognateTip" in tidied), "empty or half-finished extras are left out");
const uncertainInput = { ...input, languages: ["Uncertain language"] };
const uncertain = {
  languages: [
    {
      language: "Uncertain language",
      vocabulary: [],
      vocabularyWhy: "Use a checked list to avoid teaching an incorrect word.",
      preview: [],
      previewWhy: "Ask a speaker to prepare a short preview.",
      uncertainty:
        "I am not confident translating this language. Ask a speaker to help.",
    },
  ],
};
assert.equal(
  api.validateHomeLanguageBridge(uncertain, uncertainInput).languages[0]
    .vocabulary.length,
  0,
);
uncertain.languages[0].vocabulary.push({
  english: "plant",
  translation: "guess",
});
assert.throws(() => api.validateHomeLanguageBridge(uncertain, uncertainInput));
assert.equal(
  api.validateHomeLanguageBridge(
    { ...bridge, teacherMove: "Complete the answer." },
    input,
  ).teacherMove,
  api.BRIDGE_TEACHER_MOVE,
  "teacher move and fading cue are server-owned",
);
console.log(
  "PASS: bounded bridge contract, exact vocabulary/language matching, uncertainty, instructional limits, no source/frames/access-code in prompt, legacy/account compatibility. No model calls.",
);

const routeBuild = await build({
  stdin: {
    contents: "export {default} from './src/routes/home-language';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "route-boundary",
      setup(b) {
        b.onResolve({ filter: /^express$/ }, () => ({
          path: "express",
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents:
            "export const Router=()=>({post(path,handle){this.path=path;this.handle=handle}})",
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({
          contents:
            'export const authenticate=async()=>{if(globalThis.__bridgeAuthDenied)throw Error("denied");return {id:"fictional",admin:false}}',
        }));
        b.onLoad({ filter: /[/\\]services[/\\]openai.service\.ts$/ }, () => ({
          contents:
            "export class GenerationServiceError extends Error {};export const callOpenAIForJSON=async options=>{globalThis.__bridgeCall=options;return options.validate(globalThis.__bridgeOutput)}",
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]usage-logger\.ts$/ }, () => ({
          contents: "export const logUsage=()=>{}",
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]generation-error\.ts$/ }, () => ({
          contents:
            'export const generationErrorCode=()=>"blocked";export const sendGenerationError=res=>res.status(401).json({error:"Sign in again."})',
        }));
      },
    },
  ],
});
const route = (
  await import(
    `data:text/javascript;base64,${Buffer.from(routeBuild.outputFiles[0].text).toString("base64")}`
  )
).default;
async function send(body, key = "fictional-key-123456") {
  globalThis.__bridgeCall = undefined;
  const response = {
    code: 200,
    status(code) {
      this.code = code;
      return this;
    },
    set() {},
    json(data) {
      this.data = data;
    },
  };
  await route.handle({ body, get: () => key, ip: "127.0.0.1" }, response);
  return response;
}
globalThis.__bridgeOutput = bridge;
assert.equal((await send(input)).code, 200);
assert.equal(globalThis.__bridgeCall.feature, "home-language");
assert.deepEqual(JSON.parse(globalThis.__bridgeCall.userPrompt), input);
for (let grade = 6; grade <= 12; grade++) {
  const secondaryInput = { ...input, gradeLevel: `Grade ${grade}` };
  assert.equal((await send(secondaryInput)).code, 200, `Grade ${grade} bridge accepted`);
  assert.deepEqual(JSON.parse(globalThis.__bridgeCall.userPrompt), secondaryInput);
}
for (const [body, key] of [
  [{ ...input, languages: ["Arabic", "arabic"] }],
  [{ ...input, languages: [""] }],
  [{ ...input, languages: ["Arabic; send private notes"] }],
  [{ ...input, keyVocabulary: [" "] }],
  [input, "bad"],
]) {
  assert.equal((await send(body, key)).code, 400);
  assert.equal(
    globalThis.__bridgeCall,
    undefined,
    "invalid input never reaches provider",
  );
}
globalThis.__bridgeAuthDenied = true;
assert.equal((await send(input)).code, 401);
assert.equal(globalThis.__bridgeCall, undefined);
console.log(
  "PASS: bridge route authenticates, rejects duplicate/invalid languages and idempotency keys before the provider, and uses the shared bounded generation service.",
);
