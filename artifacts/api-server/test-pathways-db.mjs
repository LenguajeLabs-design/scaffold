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
const schema = "pathways_test_" + randomUUID().replaceAll("-", "");
const temporary = await mkdtemp(path.resolve(".pathways-test-"));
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
  const samplePathway = JSON.parse(
    await readFile("fixtures/pathway-template.json", "utf8"),
  );
  const actor = {
    id: "fictional-pathway-teacher",
    kind: "google",
    email: "teacher@example.com",
    admin: false,
  };
  const other = {
    ...actor,
    id: "other-pathway-teacher",
    email: "other@example.com",
  };
  await api.initializeAccountStore();
  // Recreate an actual pre-Task-10 schema, then seed a legacy row before upgrade.
  await api.pool.query(
    "DROP TABLE scaffold_units; ALTER TABLE scaffold_saved_lessons DROP COLUMN unit_client_id, DROP COLUMN unit_stage",
  );
  await api.upsertAccount(actor);
  await api.upsertAccount(other);
  const lessonInput = {
    id: randomUUID(),
    title: api.sample.title,
    gradeLevel: "Grade 4",
    languageSupportLevel: "4",
    topic: "Character actions",
    lesson: api.sample,
    planSettings: { checkIn: { choice: "hold", date: "2026-12-11" } },
  };
  await api.saveAccountLesson(actor, lessonInput);
  const before = (await api.pool.query("SELECT * FROM scaffold_saved_lessons"))
    .rows[0];
  await api.initializeAccountStore();
  await api.initializeAccountStore();
  const after = (await api.pool.query("SELECT * FROM scaffold_saved_lessons"))
    .rows[0];
  const { unit_client_id, unit_stage, ...legacy } = after;
  assert.equal(unit_client_id, null);
  assert.equal(unit_stage, null);
  assert.deepEqual(legacy, before);
  assert.deepEqual((await api.listAccountLessons(actor))[0].lesson, api.sample);
  assert.equal((await api.listAccountUnits(actor)).length, 0);
  await api.saveAccountUnit(actor, samplePathway);
  await api.saveAccountUnit(other, samplePathway);
  assert.deepEqual(
    (await api.listAccountUnits(actor))[0].pathway,
    samplePathway,
  );
  assert.equal((await api.listAccountUnits(actor)).length, 1);
  const changed = {
    ...samplePathway,
    title: "Edited repository-template test",
  };
  await api.saveAccountUnit(actor, changed);
  assert.equal((await api.listAccountUnits(actor)).length, 1);
  assert.equal((await api.listAccountUnits(actor))[0].title, changed.title);
  await api.pool.query(
    "UPDATE scaffold_saved_lessons SET unit_client_id=$1,unit_stage='joint' WHERE account_id=$2",
    [samplePathway.id, actor.id],
  );
  await api.saveAccountLesson(other, lessonInput);
  await api.pool.query(
    "UPDATE scaffold_saved_lessons SET unit_client_id=$1,unit_stage='joint' WHERE account_id=$2",
    [samplePathway.id, other.id],
  );
  await api.deleteAccountUnit(actor, randomUUID());
  assert.equal((await api.listAccountUnits(actor)).length, 1);
  await api.deleteAccountUnit(actor, samplePathway.id);
  await api.deleteAccountUnit(actor, samplePathway.id);
  assert.equal((await api.listAccountUnits(actor)).length, 0);
  const surviving = (
    await api.pool.query(
      "SELECT * FROM scaffold_saved_lessons WHERE account_id=$1",
      [actor.id],
    )
  ).rows[0];
  assert.equal(surviving.unit_client_id, null);
  assert.equal(surviving.unit_stage, null);
  assert.deepEqual(surviving.lesson, before.lesson);
  assert.deepEqual(surviving.plan_settings, before.plan_settings);
  assert.equal((await api.listAccountUnits(other)).length, 1);
  const otherLinked = (
    await api.pool.query(
      "SELECT unit_client_id,unit_stage FROM scaffold_saved_lessons WHERE account_id=$1",
      [other.id],
    )
  ).rows[0];
  assert.equal(otherLinked.unit_client_id, samplePathway.id);
  assert.equal(otherLinked.unit_stage, "joint");
  await api.saveAccountUnit(actor, samplePathway);
  await api.deleteAccountLessons(actor, lessonInput.id);
  assert.equal(
    (await api.listAccountUnits(actor)).length,
    1,
    "single-lesson deletion keeps units",
  );
  await api.saveAccountLesson(actor, lessonInput);
  await api.deleteAccountLessons(actor);
  await api.deleteAccountLessons(actor);
  assert.equal((await api.listAccountUnits(actor)).length, 0);
  assert.equal((await api.listAccountLessons(actor)).length, 0);
  assert.equal((await api.listAccountUnits(other)).length, 1);
  assert.equal((await api.listAccountLessons(other)).length, 1);
  await api.pool.query("DELETE FROM scaffold_accounts WHERE id=$1", [other.id]);
  assert.equal(
    (await api.listAccountUnits(other)).length,
    0,
    "account deletion cascades units",
  );
  console.log(
    "PASS: real PostgreSQL repeated upgrade, unchanged old rows, save/update/reload, ownership, pathway deletion unlinks and preserves lessons/settings, delete-all, account cascade.",
  );
} finally {
  await api?.pool.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
  await admin.end();
  await rm(temporary, { recursive: true, force: true });
}
