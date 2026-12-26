// Stored share-link routes with a fictional lesson and an in-memory store. No model or database calls.
import assert from "node:assert/strict";
import { build } from "esbuild";

globalThis.__shareActor = { id: "fictional-teacher", kind: "google", email: "teacher@example.com", admin: false };
globalThis.__shareCalls = [];
globalThis.__shares = new Map();
const bundled = await build({
  stdin: {
    contents: `export {default as router, parseSharedSnapshot, MAX_SNAPSHOT_BYTES} from './src/routes/shares.ts'; export {DEMO_LESSON_PLAN as sample} from '../speak-your-lesson/src/data/demo-lesson.ts';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [{
    name: "route-boundaries",
    setup(b) {
      b.onResolve({ filter: /^express$/ }, () => ({ path: "router", namespace: "test" }));
      b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
        contents: `export const Router=()=>({routes:[],get(path,handler){this.routes.push({method:'GET',path,handler})},post(path,handler){this.routes.push({method:'POST',path,handler})},delete(path,handler){this.routes.push({method:'DELETE',path,handler})}})`,
      }));
      b.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({
        contents: `export class AccessError extends Error{}; export async function authenticate(){if(!globalThis.__shareActor)throw new AccessError('Sign in');return globalThis.__shareActor}`,
      }));
      b.onResolve({ filter: /^@workspace\/db$/ }, () => ({ path: "db", namespace: "test-db" }));
      b.onLoad({ filter: /.*/, namespace: "test-db" }, () => ({ contents: `export const pool={query(){throw Error('no database in this test')}}` }));
      b.onLoad({ filter: /[/\\]lib[/\\]share-store\.ts$/ }, () => ({
        contents: `
          export const SHARE_ID_PATTERN=/^[A-Za-z0-9_-]{22}$/; export const MAX_ACTIVE_SHARES=50; export class ShareLimitError extends Error{};
          export async function createShare(a,title,snapshot){if(globalThis.__shareFail)throw Error('private database details');if(globalThis.__shareFull)throw new ShareLimitError();const id='A'.repeat(21)+globalThis.__shares.size;globalThis.__shares.set(id,{owner:a.id,title,snapshot});globalThis.__shareCalls.push(['create',a.id]);return {id,title,createdAt:'2026-12-13T00:00:00Z',expiresAt:'2027-01-12T00:00:00Z'}}
          export async function readShare(id){const s=globalThis.__shares.get(id);return s?{snapshot:s.snapshot,expiresAt:'2027-01-12T00:00:00Z'}:null}
          export async function listShares(a){return [...globalThis.__shares].filter(([,s])=>s.owner===a.id).map(([id,s])=>({id,title:s.title}))}
          export async function deleteShare(a,id){globalThis.__shareCalls.push(['delete',a.id,id]);const s=globalThis.__shares.get(id);if(s&&s.owner===a.id)globalThis.__shares.delete(id)}
          export async function deleteAllShares(a){for(const [id,s] of globalThis.__shares)if(s.owner===a.id)globalThis.__shares.delete(id)}`,
      }));
    },
  }],
});
const { router, parseSharedSnapshot, sample, MAX_SNAPSHOT_BYTES } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);

async function send(method, path, { body, id } = {}) {
  const response = {
    code: 200, headers: {},
    status(code) { this.code = code; return this; },
    set(k, v) { this.headers[k] = v; },
    json(value) { this.body = value; },
    end() {},
  };
  await router.routes.find((r) => r.method === method && r.path === path).handler({ body, params: { id } }, response);
  assert.equal(response.headers["Cache-Control"], "no-store");
  return response;
}

const plan = {
  lesson: { ...sample, teachingMoveFrame: sample.sentenceFrames[1] },
  gradeLevel: "Grade 4",
  languageSupportLevel: "4",
  topic: "Character actions",
  planSettings: { checkIn: { choice: "hold", date: "2026-12-11" } },
  lessonTiming: { lessonLength: 45, stepMinutes: { warmUp: 5, mainActivity: 25 } },
};

// Only known plan fields are stored; anything else is dropped.
const created = await send("POST", "/shares", {
  body: { plan: { ...plan, accountOwner: "hashed-account", email: "teacher@example.com", notes: "private" } },
});
assert.equal(created.code, 201);
const stored = [...globalThis.__shares.values()][0];
assert.equal(stored.owner, "fictional-teacher");
assert.equal(stored.title, sample.title);
for (const key of ["accountOwner", "email", "notes"]) assert.equal(stored.snapshot[key], undefined);
assert.deepEqual(stored.snapshot.planSettings, plan.planSettings);
assert.deepEqual(stored.snapshot.lessonTiming, plan.lessonTiming);
assert.deepEqual(stored.snapshot.lesson, plan.lesson);

// Opening needs no sign-in, and leaks no referrer.
globalThis.__shareActor = null;
const opened = await send("GET", "/shares/:id", { id: created.body.share.id });
assert.equal(opened.code, 200);
assert.equal(opened.headers["Referrer-Policy"], "no-referrer");
assert.deepEqual(opened.body.plan, stored.snapshot);
assert.equal(opened.body.plan.lesson.teachingMoveFrame, sample.sentenceFrames[1], "shared links preserve the explicit teaching-move frame");
for (const id of ["bad", "A".repeat(23), "../../etc", "B".repeat(22)])
  assert.equal((await send("GET", "/shares/:id", { id })).code, 404);
for (const [method, path] of [["POST", "/shares"], ["GET", "/shares"], ["DELETE", "/shares/:id"], ["DELETE", "/shares"]])
  assert.equal((await send(method, path, { body: { plan }, id: created.body.share.id })).code, 401);
assert.equal(globalThis.__shares.size, 1);

// Another teacher can't turn off someone else's link.
globalThis.__shareActor = { id: "other-teacher", kind: "guest", admin: false };
assert.equal((await send("DELETE", "/shares/:id", { id: created.body.share.id })).code, 204);
assert.equal((await send("GET", "/shares/:id", { id: created.body.share.id })).code, 200);
assert.equal((await send("GET", "/shares")).body.shares.length, 0);

// The owner can, and the link then stops working.
globalThis.__shareActor = { id: "fictional-teacher", kind: "google", email: "teacher@example.com", admin: false };
assert.equal((await send("GET", "/shares")).body.shares.length, 1);
assert.equal((await send("DELETE", "/shares/:id", { id: created.body.share.id })).code, 204);
assert.equal((await send("GET", "/shares/:id", { id: created.body.share.id })).code, 404);

// Invalid or oversized plans are refused.
const invalid = [
  null, {}, { ...plan, lesson: { title: "only a title" } }, { ...plan, gradeLevel: 4 },
  { ...plan, topic: "x".repeat(201) }, { ...plan, planSettings: { checkIn: { choice: "hold", date: "not a date" } } },
  { ...plan, lessonTiming: { lessonLength: 45, stepMinutes: { notAStep: 5 } } },
  { ...plan, planningDiagnosis: { learningGoal: "x", selectedAlternativeIds: "nope" } },
];
for (const value of invalid) {
  assert.equal(parseSharedSnapshot(value), null);
  assert.equal((await send("POST", "/shares", { body: { plan: value } })).code, 400);
}
assert.ok(parseSharedSnapshot({ ...plan, unitProfile: null }));
const huge = await send("POST", "/shares", { body: { plan: { ...plan, lesson: { ...sample, teacherNotes: "x".repeat(MAX_SNAPSHOT_BYTES) } } } });
assert.equal(huge.code, 413);
assert.match(huge.body.error, /too large/);

// Limits and failures give plain messages without internal details.
globalThis.__shareFull = true;
const full = await send("POST", "/shares", { body: { plan } });
assert.equal(full.code, 409);
assert.equal(full.body.code, "share_limit");
globalThis.__shareFull = false;
globalThis.__shareFail = true;
const failed = await send("POST", "/shares", { body: { plan } });
assert.equal(failed.code, 503);
assert.ok(!JSON.stringify(failed.body).includes("database"));

console.log("PASS: stored share links: field allowlist, open without sign-in, owner-only turn-off, invalid/oversized refusals, limits and safe failures. No model or database calls.");
