// Invoked only by rehearse-database-restore.py against its private local socket.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const target = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.equal(target.protocol, "postgresql:");
assert.equal(target.hostname, "");
assert.equal(target.searchParams.get("host")?.startsWith("/private/tmp/scaffold-restore-"), true);
assert.equal(target.pathname, "/scaffold_restore_drill");
const requireApi = createRequire(path.resolve("artifacts/api-server/package.json"));
const { build } = requireApi("esbuild");
const temporary = await mkdtemp(path.resolve("lib/db/.restore-store-test-"));
try {
  const outfile = path.join(temporary, "store.mjs");
  await build({
    stdin: {
      contents: `
        export { pool } from "./lib/db/src/index.ts";
        export { initializeAccountStore, upsertAccount, saveAccountLesson, listAccountLessons } from "./artifacts/api-server/src/lib/account-store.ts";
        export { GenerateLessonPlanResponse } from "./lib/api-zod/src/index.ts";
        export { DEMO_LESSON_PLAN } from "./artifacts/speak-your-lesson/src/data/demo-lesson.ts";
      `,
      resolveDir: process.cwd(),
    },
    outfile, bundle: true, platform: "node", format: "esm", external: ["pg"],
  });
  const api = await import(pathToFileURL(outfile));
  try {
    await api.initializeAccountStore();
    const id = `restore-fixture-${crypto.randomUUID()}`;
    const actor = { id, email: "restore-fixture@example.invalid", admin: false };
    const other = { id: `${id}-other`, email: "other@example.invalid", admin: false };
    const lessonId = crypto.randomUUID();
    await api.upsertAccount(actor);
    await api.saveAccountLesson(actor, {
      id: lessonId, title: "Recovery fixture", gradeLevel: "Grade 4",
      languageSupportLevel: "4", topic: "Recovery fixture",
      lesson: api.DEMO_LESSON_PLAN,
    });
    const saved = (await api.listAccountLessons(actor)).find((item) => item.id === lessonId);
    assert.ok(saved);
    assert.ok(api.GenerateLessonPlanResponse.safeParse(saved.lesson).success);
    assert.equal((await api.listAccountLessons(other)).length, 0);
    await api.pool.query("DELETE FROM scaffold_accounts WHERE id = $1", [id]);
    assert.equal((await api.listAccountLessons(actor)).length, 0);
    console.log(JSON.stringify({
      legacy_account_store_initializes: true,
      fictional_plan_save_and_retrieve: true,
      restored_lesson_contract_valid: true,
      account_isolation: true,
      fictional_fixture_removed: true,
    }));
  } finally {
    await api.pool.end();
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
