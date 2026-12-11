// Uses only the permitted repository template, never the teacher's real plan.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";

const sample = JSON.parse(
  await readFile("fixtures/pathway-template.json", "utf8"),
);
globalThis.__unitActor = {
  id: "fictional-account",
  kind: "google",
  email: "teacher@example.com",
};
globalThis.__unitCalls = [];
const bundled = await build({
  stdin: {
    contents: `export {default as router} from './src/routes/units.ts'; export {languagePathwaySchema as schema} from '@workspace/api-zod';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    {
      name: "route-boundaries",
      setup(b) {
        b.onResolve({ filter: /^express$/ }, () => ({
          path: "router",
          namespace: "test",
        }));
        b.onLoad({ filter: /.*/, namespace: "test" }, () => ({
          contents: `export const Router=()=>({routes:[],get(path,handler){this.routes.push({method:'GET',path,handler})},post(path,handler){this.routes.push({method:'POST',path,handler})},delete(path,handler){this.routes.push({method:'DELETE',path,handler})}})`,
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({
          contents: `export class AccessError extends Error{}; export async function authenticate(req,options){if(!options.requireAccount)throw Error('verified account required');if(!globalThis.__unitActor)throw new AccessError('Sign in');return globalThis.__unitActor}`,
        }));
        b.onLoad({ filter: /[/\\]lib[/\\]account-store\.ts$/ }, () => ({
          contents: `
      export const upsertAccount=async a=>({id:a.id,email:a.email,marketingOptIn:false});
      export const listAccountUnits=async a=>{globalThis.__unitCalls.push(['list',a.id]);return []};
      export const saveAccountUnit=async(a,p)=>{if(globalThis.__unitFail)throw Error('private database details');globalThis.__unitCalls.push(['save',a.id,p]);return {id:p.id,pathway:p}};
      export const deleteAccountUnit=async(a,id)=>{globalThis.__unitCalls.push(['delete',a.id,id])};`,
        }));
      },
    },
  ],
});
const { router, schema } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);
assert.ok(schema.safeParse(sample).success);
const invalid = (patch) =>
  assert.equal(schema.safeParse({ ...sample, ...patch }).success, false);
invalid({ weeks: 2.5 });
invalid({ overview: "x".repeat(2001) });
invalid({ finalTask: "x".repeat(501) });
invalid({ functions: ["argue", "argue"] });
invalid({ functions: ["argue", "explain", "describe", "compare"] });
invalid({
  stages: sample.stages.map((s, i) => (i ? s : { ...s, id: "joint" })),
});
for (const weeks of [[1, 1], [1.2], [9]])
  invalid({ stages: sample.stages.map((s, i) => (i ? s : { ...s, weeks })) });
invalid({ wordBank: [...sample.wordBank, sample.wordBank[0]] });
invalid({
  wordBank: Array.from({ length: 21 }, (_, i) => ({
    word: `word ${i}`,
    introducedAt: "field",
  })),
});
invalid({ routines: sample.routines.slice(0, 1) });
invalid({ routines: [...sample.routines, sample.routines[0]] });
invalid({ routines: [sample.routines[0], sample.routines[0]] });
invalid({ genre: { type: "argument", subtype: "cyclical" } });
invalid({ topics: Array(4).fill(sample.topics[0]) });
invalid({ topics: [{ ...sample.topics[0], words: Array(9).fill("word") }] });
const shorter = { ...sample, weeks: 4 };
invalid(shorter);
assert.equal(
  schema.parse({
    ...sample,
    sourceDocument: "must not be stored",
    fullText: "must not be stored",
  }).sourceDocument,
  undefined,
);
async function send(method, body, id) {
  const response = {
    code: 200,
    headers: {},
    status(code) {
      this.code = code;
      return this;
    },
    set(k, v) {
      this.headers[k] = v;
    },
    json(body) {
      this.body = body;
    },
    end() {},
  };
  const path = method === "DELETE" ? "/account/units/:id" : "/account/units";
  await router.routes
    .find((r) => r.method === method && r.path === path)
    .handler({ body, params: { id } }, response);
  assert.equal(response.headers["Cache-Control"], "no-store");
  return response;
}
assert.equal((await send("GET")).code, 200);
assert.equal(
  (
    await send("POST", {
      accountId: "forged",
      pathway: { ...sample, fullText: "not saved" },
    })
  ).code,
  200,
);
assert.equal(globalThis.__unitCalls.at(-1)[1], "fictional-account");
assert.equal(globalThis.__unitCalls.at(-1)[2].fullText, undefined);
assert.equal(
  (await send("POST", { pathway: { ...sample, overview: "x".repeat(2001) } }))
    .code,
  400,
);
assert.equal((await send("DELETE", {}, sample.id)).code, 204);
assert.deepEqual(globalThis.__unitCalls.at(-1), [
  "delete",
  "fictional-account",
  sample.id,
]);
for (const id of ["bad", [sample.id], "' OR 1=1"])
  assert.equal((await send("DELETE", {}, id)).code, 400);
globalThis.__unitFail = true;
const failed = await send("POST", { pathway: sample });
assert.equal(failed.code, 503);
assert.ok(!JSON.stringify(failed.body).includes("database"));
globalThis.__unitActor = null;
for (const method of ["GET", "POST", "DELETE"])
  assert.equal((await send(method, { pathway: sample }, sample.id)).code, 401);
console.log(
  "PASS: bounded shared pathway contract, cross-field validation, source-field stripping, verified-account routes, ownership, invalid inputs and safe failures. No model calls.",
);
