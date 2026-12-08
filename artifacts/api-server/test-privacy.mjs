import assert from "node:assert/strict";
import { build } from "esbuild";

async function load(contents, plugins = []) {
  const result = await build({ stdin: { contents, resolveDir: process.cwd() }, bundle: true, platform: "node", format: "esm", write: false, plugins });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
}
const { findPersonalDetails: find, removePersonalDetail: remove } = await load("export * from '../speak-your-lesson/src/lib/personal-details.ts'");
for (const input of ["Student Mira needs partner rehearsal.", "Our pupil Élodie can retell.", "Mira is a student who needs rehearsal.", "Learner named Niko can explain."]) {
  assert.equal(find(input).filter(item => item.kind === "possible name").length, 1, input);
}
for (const input of ["Students read Charlotte's Web by E. B. White.", "Read about the character Charlotte. Students explain her choice.", "Students Explain the reasons.", "Compare chapters 3 and 4 on 2026-12-08."]) assert.deepEqual(find(input), [], input);
const input = "Student Mira has ID: AB12345. Contact fictional@example.com or +1 (202) 555-0148.";
const findings = find(input);
assert.equal(findings.some(item => item.text === "ID" && item.kind === "possible name"), false);
assert.deepEqual(new Set(findings.map(item => item.kind)), new Set(["possible name", "email", "phone number", "identifier"]));
assert.equal(remove(input, findings[0]).includes("Mira"), false);
assert.equal(find("Nothing identifying here.").length, 0);

globalThis.__privacyAuth = "teacher-a";
globalThis.__privacyDeletes = [];
const { default: router } = await load("export {default} from './src/routes/account.ts'", [{
  name: "privacy-boundaries", setup(b) {
    b.onResolve({ filter: /^express$/ }, () => ({ path: "express", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const Router=()=>({routes:[],get(){},post(){},delete(path,handler){this.routes.push({path,handler})}})" }));
    b.onLoad({ filter: /[/\\]lib[/\\]auth\.ts$/ }, () => ({ contents: `export class AccessError extends Error{}; export const authenticate=async(req,options)=>{if(!options.requireAccount)throw Error('account auth required'); if(globalThis.__privacyAuth===null)throw new AccessError('Sign in'); return {id:globalThis.__privacyAuth};}` }));
    b.onLoad({ filter: /[/\\]lib[/\\]usage-logger\.ts$/ }, () => ({ contents: "export const logUsage=()=>{}" }));
    b.onLoad({ filter: /[/\\]lib[/\\]account-store\.ts$/ }, () => ({ contents: "export const upsertAccount=()=>{};export const listAccountLessons=()=>{};export const saveAccountLesson=()=>{};export const deleteAccountLessons=async(actor,id)=>{globalThis.__privacyDeletes.push({actor:actor.id,id});if(globalThis.__privacyFail)throw Error('offline')};" }));
  },
}]);
async function send(path, id) {
  const response = { code: 200, status(code) { this.code = code; return this; }, set() {}, json(body) { this.body = body; }, end() {} };
  await router.routes.find(route => route.path === path).handler({ params: id === undefined ? {} : { id }, body: { accountId: "forged-other-account" } }, response);
  return response;
}
const id = "11111111-1111-4111-8111-111111111111";
assert.equal((await send("/account/lessons/:id", id)).code, 204);
assert.deepEqual(globalThis.__privacyDeletes.at(-1), { actor: "teacher-a", id });
assert.equal((await send("/account/lessons")).code, 204);
assert.deepEqual(globalThis.__privacyDeletes.at(-1), { actor: "teacher-a", id: undefined });
for (const invalid of ["bad", [id], "' OR 1=1"]) assert.equal((await send("/account/lessons/:id", invalid)).code, 400);
globalThis.__privacyAuth = null;
assert.equal((await send("/account/lessons")).code, 401);
globalThis.__privacyAuth = "teacher-a"; globalThis.__privacyFail = true;
assert.equal((await send("/account/lessons/:id", id)).code, 503);
console.log("PASS: local identifier suggestions, literary false-positive guards, exact removal; verified-account-only one/all deletion, validation and retryable failures.");
