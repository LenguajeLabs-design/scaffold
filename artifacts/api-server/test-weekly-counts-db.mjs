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
const schema = "weekly_test_" + randomUUID().replaceAll("-", "");
const temporary = await mkdtemp(path.resolve(".weekly-test-"));
let api;
try {
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  url.searchParams.set("options", `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
  await build({
    stdin: {
      contents: `export * from './src/lib/weekly-counts.ts'; export {pool} from '@workspace/db';`,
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
  await api.initializeWeeklyCounts();
  await api.initializeWeeklyCounts();
  assert.deepEqual(await api.listWeeklyReturns(), []);
  await Promise.all(Array.from({ length: 12 }, () => api.countWeeklyEvent("plan_in_new_week")));
  await api.countWeeklyEvent("first_plan_created");
  await api.countWeeklyEvent("welcome_back_viewed");
  await api.countWeeklyEvent("welcome_back_answered");
  await api.countWeeklyEvent("plan_saved");
  const [thisWeek, ...none] = await api.listWeeklyReturns();
  assert.equal(none.length, 0);
  const { week, ...totals } = thisWeek;
  assert.equal(new Date(`${week}T00:00:00Z`).getUTCDay(), 1, "weeks start on Monday");
  assert.deepEqual(totals, { firstPlans: 1, returningPlanners: 12, welcomeBackViews: 1, welcomeBackAnswers: 1 });
  await api.pool.query("INSERT INTO scaffold_weekly_counts SELECT $1::date - 7 * n, 'first_plan_created', n FROM generate_series(1, 10) n", [week]);
  const weeks = await api.listWeeklyReturns();
  assert.equal(weeks.length, 8, "eight weeks, newest first");
  assert.equal(weeks[0].week, week);
  assert.equal(weeks[7].firstPlans, 7);
  const { rows } = await api.pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'scaffold_weekly_counts' ORDER BY 1");
  assert.deepEqual(rows.map((row) => row.column_name), ["event", "total", "week"], "nothing but totals is stored");
  await api.pool.query("DROP TABLE scaffold_weekly_counts");
  await assert.doesNotReject(api.countWeeklyEvent("first_plan_created"), "a failed count never interrupts planning");
  console.log("PASS: real PostgreSQL weekly totals: repeated startup, concurrent counting, unlisted events ignored, eight weeks shown, totals only, safe failure.");
} finally {
  await api?.pool.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
  await admin.end();
  await rm(temporary, { recursive: true, force: true });
}
