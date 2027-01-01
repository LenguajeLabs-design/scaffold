import assert from "node:assert/strict";
import { build } from "esbuild";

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
const { parsePlanSettings, savedPlanSettings, sample, SaveAccountLessonBody } =
  await load(`
export * from './src/lib/plan-settings.ts';
export { DEMO_LESSON_PLAN as sample } from '../speak-your-lesson/src/data/demo-lesson.ts';
export { SaveAccountLessonBody } from '@workspace/api-zod';`);
const checkIn = { choice: "hold", date: "2026-12-03" };
const lessonTimings = {
  lessonLength: 50,
  stepMinutes: {
    warmUp: 5,
    mainActivity: 25,
    speakingActivity: 10,
    exitTicket: 5,
  },
};
assert.deepEqual(
  parsePlanSettings({ checkIn, lessonTimings }),
  { checkIn, lessonTimings },
  "mismatched totals remain valid settings",
);
assert.equal(parsePlanSettings(undefined), undefined);
assert.deepEqual(
  parsePlanSettings({ checkIn: null }),
  { checkIn: null },
  "explicit clearing is distinct from omission",
);
for (const bad of [
  null,
  [],
  { checkIn: { choice: "level_4", date: checkIn.date } },
  { checkIn: { ...checkIn, date: "2026-02-30" } },
  { checkIn: { ...checkIn, notes: "fictional private detail" } },
  { observations: "fictional text" },
  { lessonTimings: { ...lessonTimings, lessonLength: 2.5 } },
  { lessonTimings: { ...lessonTimings, stepMinutes: { mainActivity: -1 } } },
  {
    lessonTimings: {
      ...lessonTimings,
      stepMinutes: { mainActivity: Infinity },
    },
  },
  {
    lessonTimings: {
      ...lessonTimings,
      stepMinutes: { mainActivity: 10, student: "fictional" },
    },
  },
]) {
  assert.throws(() => parsePlanSettings(bad), undefined, JSON.stringify(bad));
}
for (const value of [undefined, null, {}, { checkIn: { choice: "bad" } }]) {
  assert.deepEqual(
    savedPlanSettings({ id: "legacy", lesson: sample, planSettings: value }),
    { id: "legacy", lesson: sample },
  );
}

const router = await load(
  "export { default } from './src/routes/account.ts';",
  [
    {
      name: "account-boundary",
      setup(b) {
        b.onResolve({ filter: /^express$/ }, () => ({
          path: "express",
          namespace: "stub",
        }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents:
            "export const Router=()=>({get(){},delete(){},post(path,handle){this.handle=handle}});",
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({
          contents:
            'export class AccessError extends Error {}; export const authenticate=async()=>({id:"fictional",email:"teacher@example.com"});',
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]usage-logger\.ts$/ }, () => ({
          contents: "export const logUsage=()=>{};",
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]account-store\.ts$/ }, () => ({
          contents:
            'export const deleteAccount=()=>{}; export const deleteAccountLessons=async()=>{};export const upsertAccount=async()=>({email:"teacher@example.com"});export const listAccountLessons=async()=>[];export const saveAccountLesson=async(_actor,input)=>{globalThis.__settingsSaved=input;return input;};',
        }));
      },
    },
  ],
);
const body = {
  id: "11111111-1111-4111-8111-111111111111",
  title: sample.title,
  gradeLevel: "Grade 4",
  languageSupportLevel: "4",
  topic: "Character actions",
  lesson: sample,
};
assert.ok(
  SaveAccountLessonBody.safeParse({
    ...body,
    planSettings: { checkIn, lessonTimings },
  }).success,
);
async function send(data) {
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
  await router.default.handle({ body: data }, response);
  return response;
}
assert.equal((await send(body)).code, 200);
assert.equal(globalThis.__settingsSaved.planSettings, undefined);
assert.equal(
  (await send({ ...body, planSettings: { checkIn, lessonTimings } })).code,
  200,
);
assert.deepEqual(globalThis.__settingsSaved.planSettings, {
  checkIn,
  lessonTimings,
});
assert.deepEqual(
  globalThis.__settingsSaved.lesson,
  sample,
  "settings stay outside generated lesson JSON",
);
assert.equal(
  (
    await send({
      ...body,
      planSettings: { checkIn: { ...checkIn, studentNotes: "fictional" } },
    })
  ).code,
  400,
);
console.log(
  "PASS: optional settings contract, fixed choices, real dates, no free-text fields, timing mismatches/clearing, legacy reads and account route. No model calls.",
);
