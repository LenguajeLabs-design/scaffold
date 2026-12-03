// Offline comparison with the pre-Task-6 prompt. Never contacts a model.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import path from "node:path";
const root = process.cwd();
const { build } = createRequire(
  path.join(root, "artifacts/api-server/package.json"),
)("esbuild");
async function load(contents, resolveDir = root) {
  const result = await build({
    stdin: { contents, resolveDir, loader: "ts" },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
  );
}
const baselineSource = execFileSync(
  "git",
  ["show", "8ee32e0:artifacts/api-server/src/services/prompts.ts"],
  { encoding: "utf8" },
);
const baseline = await load(
  baselineSource,
  path.join(root, "artifacts/api-server/src/services"),
);
const current = await load(
  `export {buildLessonPlanPrompt} from './artifacts/api-server/src/services/prompts.ts'; export {validateLessonPlanOutput} from './artifacts/api-server/src/lib/lesson-xray.ts'; export {GenerateLessonPlanResponse} from './lib/api-zod/src/index.ts'; export {DEMO_LESSON_PLAN as sample} from './artifacts/speak-your-lesson/src/data/demo-lesson.ts';`,
);
const scenarios = JSON.parse(
  await readFile(
    "artifacts/api-server/fixtures/instructional-scenarios.json",
    "utf8",
  ),
);
const request = scenarios.find((s) => s.id === "xray-reading-modes");
const lessonXray = {
  demands: [
    {
      id: "read",
      description: "Read and identify a character action.",
      modes: ["reading"],
      sourceQuote: "Read the short passage and underline one character action.",
    },
    {
      id: "talk",
      description: "Explain an interpretation and respond to a partner.",
      modes: ["speaking", "listening"],
      sourceQuote: "Explain to a partner what the action reveals.",
    },
    {
      id: "write",
      description: "Link an interpretation to evidence in writing.",
      modes: ["writing"],
      sourceQuote: "Write an explanation using evidence from the passage.",
    },
  ],
  moves: [
    {
      action: "Rehearse an explanation with a partner before writing.",
      why: "Rehearsal helps students connect their own interpretation and evidence.",
      demandIds: ["talk", "write"],
      printables: ["frames", "writing_lines"],
    },
  ],
};
const basePayload = JSON.stringify(current.sample),
  xrayPayload = JSON.stringify({ ...current.sample, lessonXray });
const estimate = (text) => Math.ceil(Buffer.byteLength(text, "utf8") / 4);
const prompts = (builder) => {
  const p = builder(request);
  return p.systemPrompt + "\n" + p.userPrompt;
};
const baselineInput = estimate(prompts(baseline.buildLessonPlanPrompt)),
  xrayInput = estimate(prompts(current.buildLessonPlanPrompt));
const measure = (fn) => {
  for (let i = 0; i < 30; i++) fn();
  const runs = [];
  for (let i = 0; i < 300; i++) {
    const start = performance.now();
    fn();
    runs.push(performance.now() - start);
  }
  runs.sort((a, b) => a - b);
  return runs[Math.floor(runs.length / 2)];
};
const baseMs = measure(() =>
  current.GenerateLessonPlanResponse.parse(JSON.parse(basePayload)),
);
const xrayMs = measure(() =>
  current.validateLessonPlanOutput(
    JSON.parse(xrayPayload),
    request.sourceMaterial,
  ),
);
// A fixed 20ms provider stub models only transport/waiting; not model inference.
const mocked = async (payload, validate) => {
  const start = performance.now();
  await new Promise((resolve) => setTimeout(resolve, 20));
  validate(JSON.parse(payload));
  return performance.now() - start;
};
const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
const a = [],
  b = [];
for (let i = 0; i < 20; i++) {
  a.push(
    await mocked(basePayload, (x) =>
      current.GenerateLessonPlanResponse.parse(x),
    ),
  );
  b.push(
    await mocked(xrayPayload, (x) =>
      current.validateLessonPlanOutput(x, request.sourceMaterial),
    ),
  );
}
const report = {
  baselineCommit: "8ee32e0",
  method:
    "Fictional fixture; UTF-8 bytes/4 rough English token estimate; no tokenizer or live model. 20 paired requests through a fixed 20ms provider stub; median. CPU medians from 300 runs.",
  inputTokens: {
    baseline: baselineInput,
    xray: xrayInput,
    additional: xrayInput - baselineInput,
  },
  outputTokens: {
    baseline: estimate(basePayload),
    xray: estimate(xrayPayload),
    additional: estimate(xrayPayload) - estimate(basePayload),
  },
  localValidationMs: {
    baseline: baseMs,
    xray: xrayMs,
    additional: xrayMs - baseMs,
  },
  mockedRequestMs: { baseline: median(a), xray: median(b) },
  limitations:
    "Not a measurement of model latency, billed tokens, instructional quality or production p95. Existing 3000-token output cap, model and single provider call unchanged. Live review of 3–4 anonymized lessons remains before release.",
};
report.mockedSlowdownPercent =
  100 * (report.mockedRequestMs.xray / report.mockedRequestMs.baseline - 1);
report.estimatedTotalTokenIncreasePercent =
  100 *
  ((xrayInput + estimate(xrayPayload)) /
    (baselineInput + estimate(basePayload)) -
    1);
await mkdir("test-results/lesson-xray", { recursive: true });
await writeFile(
  "test-results/lesson-xray/benchmark.json",
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
if (report.mockedSlowdownPercent > 30) process.exitCode = 2;
