import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";

const url = new URL(
  process.env.TEST_DATABASE_URL ?? "postgresql://localhost/scaffold_usage_test",
);
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    ["/scaffold_usage_test", "/scaffold_settings_test"].includes(url.pathname),
  "Use an isolated local test database only",
);
if (url.searchParams.has("host"))
  assert.match(
    url.searchParams.get("host"),
    /^\/(?:private\/)?tmp\/scaffold-[\w.-]+(?:\/socket)?$/,
  );
const require = createRequire(import.meta.url);
const { Client } = createRequire(require.resolve("@workspace/db"))("pg");
const admin = new Client({ connectionString: url.href });
const schema = "settings_test_" + randomUUID().replaceAll("-", "");
const temporary = await mkdtemp(path.resolve(".settings-test-"));
let api;
try {
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  url.searchParams.set("options", `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
  await build({
    stdin: {
      contents: `export * from './src/lib/account-store.ts'; export {pool} from '@workspace/db'; export {DEMO_LESSON_PLAN as sample} from '../speak-your-lesson/src/data/demo-lesson.ts';`,
      resolveDir: process.cwd(),
    },
    outfile: path.join(temporary, "store.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    plugins: [
      {
        name: "workspace",
        setup(b) {
          b.onResolve({ filter: /^(zod|pg)$/ }, (args) => ({
            path: createRequire(args.importer).resolve(args.path),
            external: true,
          }));
          b.onResolve({ filter: /^@workspace\// }, (args) => ({
            path: require.resolve(args.path),
          }));
        },
      },
    ],
  });
  api = await import(pathToFileURL(path.join(temporary, "store.mjs")));
  const actor = {
    id: "fictional-teacher",
    email: "teacher@example.com",
    kind: "google",
    admin: false,
  };
  await api.initializeAccountStore();
  await api.pool.query(
    "ALTER TABLE scaffold_saved_lessons DROP COLUMN plan_settings",
  );
  await api.upsertAccount(actor);
  const input = {
    id: randomUUID(),
    title: api.sample.title,
    gradeLevel: "Grade 4",
    languageSupportLevel: "4",
    topic: "Character actions",
    lesson: api.sample,
  };
  await api.pool.query(
    "INSERT INTO scaffold_saved_lessons(account_id,client_id,title,grade_level,language_support_level,topic,lesson) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)",
    [
      actor.id,
      input.id,
      input.title,
      input.gradeLevel,
      input.languageSupportLevel,
      input.topic,
      JSON.stringify(input.lesson),
    ],
  );
  const before = (await api.pool.query("SELECT * FROM scaffold_saved_lessons"))
    .rows[0];
  await api.initializeAccountStore();
  await api.initializeAccountStore();
  const after = (await api.pool.query("SELECT * FROM scaffold_saved_lessons"))
    .rows[0];
  assert.equal(after.plan_settings, null);
  const { plan_settings, ...unchanged } = after;
  assert.deepEqual(
    unchanged,
    before,
    "idempotent startup adds just the optional column without touching old rows",
  );
  const old = (await api.listAccountLessons(actor))[0];
  assert.equal(Object.hasOwn(old, "planSettings"), false);
  assert.deepEqual(old.lesson, input.lesson);
  const checkIn = { choice: "increase", date: "2026-12-03" };
  const lessonTimings = {
    lessonLength: 50,
    stepMinutes: { warmUp: 5, mainActivity: 30, exitTicket: 5 },
  };
  await api.saveAccountLesson(actor, {
    ...input,
    planSettings: { checkIn, lessonTimings },
  });
  assert.deepEqual(
    (await api.listAccountLessons(actor))[0].planSettings,
    { checkIn, lessonTimings },
    "a fresh load gets both settings across devices",
  );
  await api.saveAccountLesson(actor, input);
  assert.deepEqual(
    (await api.listAccountLessons(actor))[0].planSettings,
    { checkIn, lessonTimings },
    "older clients cannot erase settings by omitting them",
  );
  const changed = { ...checkIn, choice: "fade" };
  await api.saveAccountLesson(actor, {
    ...input,
    planSettings: { checkIn: changed },
  });
  assert.deepEqual((await api.listAccountLessons(actor))[0].planSettings, {
    checkIn: changed,
    lessonTimings,
  });
  await api.saveAccountLesson(actor, {
    ...input,
    planSettings: { lessonTimings: null },
  });
  assert.deepEqual((await api.listAccountLessons(actor))[0].planSettings, {
    checkIn: changed,
  });
  await api.saveAccountLesson(actor, {
    ...input,
    planSettings: { checkIn: null },
  });
  assert.equal(
    Object.hasOwn((await api.listAccountLessons(actor))[0], "planSettings"),
    false,
  );
  const stored = (
    await api.pool.query(
      "SELECT lesson,plan_settings FROM scaffold_saved_lessons",
    )
  ).rows[0];
  assert.deepEqual(stored.lesson, input.lesson);
  assert.equal(stored.plan_settings, null);
  const bridge = JSON.parse(
    await readFile("fixtures/home-language-scenarios.json", "utf8"),
  )[0].bridge;
  await api.saveAccountLesson(actor, {
    ...input,
    lesson: {
      ...input.lesson,
      homeLanguageBridge: bridge,
      studentMaterialsLanguage: "es",
      teachingMoveFrame: input.lesson.sentenceFrames[1],
    },
  });
  assert.deepEqual(
    (await api.listAccountLessons(actor))[0].lesson.homeLanguageBridge,
    bridge,
    "bridge survives PostgreSQL save/reload without a new column",
  );
  assert.equal((await api.listAccountLessons(actor))[0].lesson.teachingMoveFrame, input.lesson.sentenceFrames[1], "target frame survives account save/reload");
  assert.equal(
    (await api.listAccountLessons(actor))[0].lesson.studentMaterialsLanguage,
    "es",
  );
  console.log(
    "PASS: optional bridge survives account PostgreSQL save and reload.",
  );
  console.log(
    "PASS: real PostgreSQL idempotent one-column upgrade, unchanged legacy rows/lesson JSON, reload, old-client preservation, partial updates and clearing.",
  );
  const other = { ...actor, id: "other-fictional-teacher", email: "other@example.com" };
  await api.upsertAccount(other);
  await api.saveAccountLesson(other, { ...input, planSettings: { checkIn, lessonTimings } });
  await api.saveAccountLesson(actor, { ...input, planSettings: { checkIn, lessonTimings } });
  await api.deleteAccountLessons(actor, randomUUID());
  assert.equal((await api.listAccountLessons(actor)).length, 1);
  await api.deleteAccountLessons(actor, input.id);
  await api.deleteAccountLessons(actor, input.id);
  assert.equal((await api.listAccountLessons(actor)).length, 0);
  assert.equal(Number((await api.pool.query("SELECT count(*) AS n FROM scaffold_saved_lessons WHERE account_id=$1", [actor.id])).rows[0].n), 0, "deleting the row removes its lesson and plan_settings together");
  await api.saveAccountLesson(actor, { ...input, planSettings: { checkIn, lessonTimings } });
  await api.saveAccountLesson(actor, { ...input, id: randomUUID(), planSettings: { checkIn } });
  await api.deleteAccountLessons(actor);
  assert.equal((await api.listAccountLessons(actor)).length, 0);
  assert.deepEqual((await api.listAccountLessons(other))[0].planSettings, { checkIn, lessonTimings }, "one/all deletion never affects another account");
  console.log("PASS: real PostgreSQL one/all deletion removes settings, is idempotent, and preserves other accounts.");
} finally {
  await api?.pool.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
  await admin.end();
  await rm(temporary, { recursive: true, force: true });
}
