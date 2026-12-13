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
const schema = "shares_test_" + randomUUID().replaceAll("-", "");
const temporary = await mkdtemp(path.resolve(".shares-test-"));
let api;
try {
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  url.searchParams.set("options", `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
  await build({
    stdin: {
      contents: `export * from './src/lib/share-store.ts'; export {runRetentionCleanup, RETENTION} from './src/lib/retention.ts'; export {initializeUsageStore} from './src/lib/usage-store.ts'; export {pool} from '@workspace/db'; export {DEMO_LESSON_PLAN as sample} from '../speak-your-lesson/src/data/demo-lesson.ts';`,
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
  const teacher = { id: "fictional-share-teacher", kind: "google", email: "teacher@example.com", admin: false };
  const guest = { id: "fictional-guest-browser", kind: "guest", admin: false };
  const snapshot = { lesson: api.sample, gradeLevel: "Grade 4", languageSupportLevel: "4", topic: "Character actions" };
  await api.initializeShareStore();
  await api.initializeShareStore();

  // Random, unguessable ids that match the route pattern.
  const ids = new Set(Array.from({ length: 500 }, api.newShareId));
  assert.equal(ids.size, 500);
  for (const id of ids) assert.match(id, api.SHARE_ID_PATTERN);

  const made = await api.createShare(teacher, api.sample.title, snapshot);
  assert.match(made.id, api.SHARE_ID_PATTERN);
  const days = (new Date(made.expiresAt) - new Date(made.createdAt)) / 86400000;
  assert.ok(Math.abs(days - api.SHARE_LIFETIME_DAYS) < 0.01, "links expire after 30 days");
  assert.deepEqual((await api.readShare(made.id)).snapshot, snapshot);
  assert.equal((await api.listShares(teacher)).length, 1);
  assert.equal((await api.listShares(guest)).length, 0);

  // Only the creator can turn a link off; turning it off deletes the stored copy.
  assert.equal(await api.deleteShare(guest, made.id), false);
  assert.ok(await api.readShare(made.id));
  assert.equal(await api.deleteShare(teacher, made.id), true);
  assert.equal(await api.readShare(made.id), null);
  assert.equal((await api.pool.query("SELECT count(*)::int AS n FROM scaffold_shared_plans")).rows[0].n, 0);

  // Expired links stop opening at once and are deleted by the next clean-up.
  const old = await api.createShare(teacher, "Old", snapshot);
  const kept = await api.createShare(guest, "Kept", snapshot);
  await api.pool.query("UPDATE scaffold_shared_plans SET expires_at = now() - interval '1 second' WHERE id=$1", [old.id]);
  assert.equal(await api.readShare(old.id), null);
  assert.equal(await api.pruneExpiredShares(), 1);
  assert.ok(await api.readShare(kept.id));

  // Per-owner limit, enforced even for concurrent requests.
  const attempts = await Promise.allSettled(
    Array.from({ length: api.MAX_ACTIVE_SHARES + 5 }, () => api.createShare(teacher, "Many", snapshot)),
  );
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, api.MAX_ACTIVE_SHARES);
  assert.ok(attempts.filter((r) => r.status === "rejected").every((r) => r.reason instanceof api.ShareLimitError));
  assert.equal(await api.deleteAllShares(teacher), api.MAX_ACTIVE_SHARES);
  assert.equal((await api.listShares(teacher)).length, 0);
  assert.ok(await api.readShare(kept.id), "delete-all leaves other owners alone");
  // The daily clean-up removes old usage rows and expired links, and nothing newer.
  await api.initializeUsageStore();
  const usageRow = "INSERT INTO beta_generation_requests(id, actor, ip_hash, request_key, fingerprint, admin, reserved_tokens, started_at) VALUES ($1::uuid,'a','b',$1::text,'f',false,1, now() - $2 * interval '1 day')";
  await api.pool.query(usageRow, [randomUUID(), api.RETENTION.generationRequestDays + 1]);
  await api.pool.query(usageRow, [randomUUID(), api.RETENTION.generationRequestDays - 1]);
  await api.pool.query("UPDATE scaffold_shared_plans SET expires_at = now() - interval '1 minute' WHERE id=$1", [kept.id]);
  assert.deepEqual(await api.runRetentionCleanup(), { generationRequests: 1, sharedLinks: 1 });
  assert.equal((await api.pool.query("SELECT count(*)::int AS n FROM beta_generation_requests")).rows[0].n, 1);
  assert.deepEqual(await api.runRetentionCleanup(), { generationRequests: 0, sharedLinks: 0 });
  console.log("PASS: real PostgreSQL daily retention clean-up removes only 7-day-old usage rows and expired links.");
  console.log("PASS: real PostgreSQL share links: repeated startup, random ids, 30-day expiry, owner-only turn-off deletes the copy, expired links stop and are pruned, concurrent per-owner limit, delete-all isolation.");
} finally {
  await api?.pool.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
  await admin.end();
  await rm(temporary, { recursive: true, force: true });
}
