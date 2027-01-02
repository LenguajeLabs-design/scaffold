import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { runPathwayHttpChecks } from "./test-pathway-http-checks.mjs";

// This suite modifies its isolated database. Refuse remote or normal app DBs.
const database = new URL(process.env.TEST_DATABASE_URL ?? "postgresql://localhost/scaffold_usage_test");
if (!["localhost", "127.0.0.1"].includes(database.hostname) || database.pathname !== "/scaffold_usage_test" ||
    (database.searchParams.has("host") && !/^\/private\/tmp\/scaffold-usage-test-[a-zA-Z0-9]+$/.test(database.searchParams.get("host")))) {
  throw new Error("TEST_DATABASE_URL must target an isolated local scaffold_usage_test database");
}
process.env.DATABASE_URL = database.href;
process.env.USAGE_HASH_SECRET = "regression-only-secret-with-at-least-32-characters";
process.env.GOOGLE_CLIENT_ID = "regression-only-client-id";
process.env.GENERATION_ENABLED = "true";
process.env.REQUIRE_ACCESS_CODE = "false";
process.env.NODE_ENV = "production";
process.env.LOG_LEVEL = "silent";
process.env.CORS_ALLOWED_ORIGINS = "https://scaffolded.app";
process.env.TRUST_PROXY = "3";
process.env.BETA_DAILY_LIMIT = "4";
process.env.BETA_ACCOUNT_DAILY_LIMIT = "6";
process.env.BETA_COOLDOWN_SECONDS = "1";
process.env.BETA_IP_DAILY_LIMIT = "40";
process.env.GLOBAL_DAILY_GENERATION_LIMIT = "100";
process.env.GLOBAL_DAILY_TOKEN_LIMIT = "1000000";
process.env.GLOBAL_LIFETIME_GENERATION_LIMIT = "1000";
process.env.GLOBAL_LIFETIME_TOKEN_LIMIT = "10000000";
process.env.GLOBAL_CONCURRENT_GENERATIONS = "3";

const temporary = await mkdtemp(path.resolve(".usage-test-"));
const require = createRequire(import.meta.url);
let pool, server;
globalThis.usageLogs = [];
globalThis.providerCalls = 0;
globalThis.providerStub = async () => {
  globalThis.providerCalls++;
  throw { status: 429 };
};
try {
  await build({
    stdin: { contents: `export { default as app } from "./src/app";
      export { pool } from "@workspace/db";
      export {initializeAccountStore} from './src/lib/account-store';
      export {validatePathwayDraft, draftNoteParts} from './src/services/pathway-draft';
      export { reserve, finish, initializeUsageStore, UsageLimit } from "./src/lib/usage-store";
      export { authenticate, actorFromClaims, privateHash } from "./src/lib/auth";
      export { beta, LEASE_SECONDS } from "./src/config/beta";
      export { callOpenAIForJSON, GenerationServiceError } from "./src/services/openai.service";`, resolveDir: process.cwd(), loader: "ts" },
    outfile: path.join(temporary, "server.mjs"), bundle: true, platform: "node", format: "esm", packages: "external",
    plugins: [{ name: "test-dependencies", setup(builder) {
      builder.onResolve({ filter: /^@workspace\/integrations-openai-ai-server$/ }, () => ({ path: "provider", namespace: "stub" }));
      builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const openai = {chat: {completions: {create: (...args) => globalThis.providerStub(...args)}}};" }));
      builder.onLoad({filter:/[/\\]lib[/\\]logger\.ts$/},async args=>({contents:(await readFile(args.path,"utf8")).replace('process.env.LOG_LEVEL ?? "info"','"info"').replace(/\}\);\s*$/, '}, {write(chunk){globalThis.usageLogs.push(chunk)}});')}));
      builder.onResolve({ filter: /^(zod|pg)$/ }, args => ({ path: createRequire(args.importer).resolve(args.path), external: true }));
      builder.onResolve({ filter: /^@workspace\// }, args => ({ path: require.resolve(args.path) }));
    }}],
  });
  const api = await import(pathToFileURL(path.join(temporary, "server.mjs")));
  pool = api.pool;
  await api.initializeUsageStore();
  await api.initializeUsageStore();
  const reset = async () => { await pool.query("TRUNCATE beta_generation_requests, beta_usage_totals"); globalThis.providerCalls = 0; };
  const age = async () => { await pool.query("UPDATE beta_generation_requests SET started_at = started_at - interval '2 seconds'"); };
  const actor = (id = randomUUID(), admin = false) => ({id, admin, kind: admin ? "google" : "guest"});
  const reserve = (person, ip = "school-network", key = randomUUID(), fp = randomUUID(), tokens = 100) => api.reserve(person, ip, key, fp, tokens);
  const blocked = async (action, reason) => assert.rejects(action, e => e instanceof api.UsageLimit && e.reason === reason);
  // pino-http needs a complete logger; let the real transport logger handle HTTP.
  // Auth tests use a tiny Express wrapper with the real cookie parser and auth.
  const { default: express } = await import("express");
  const { default: cookieParser } = await import("cookie-parser");
  const probe = express();
  probe.set("trust proxy", 3);
  probe.use(cookieParser(process.env.USAGE_HASH_SECRET));
  probe.get("/guest", async (req, res) => { const person = await api.authenticate(req); res.json({ ...person, ip: req.ip }); });
  server = probe.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const guest = async (cookie, ip = "198.51.100.5") => {
    const response = await fetch(`${base}/guest`, {headers:{"X-Forwarded-For":`${ip}, 192.0.2.40, 192.0.2.41`, ...(cookie ? {Cookie:cookie} : {})}});
    assert.equal(response.status, 200);
    return { person:await response.json(), cookie:response.headers.get("set-cookie")?.split(";")[0], header:response.headers.get("set-cookie") };
  };
  await reset();
  const first = await guest();
  const second = await guest();
  assert.notEqual(first.person.id, second.person.id);
  assert.equal(first.person.admin, false);
  assert.match(first.header, /HttpOnly/); assert.match(first.header, /Secure/); assert.match(first.header, /SameSite=Lax/);
  assert.match(first.header, /Max-Age=31536000/); assert.ok(!first.header.includes("Domain="));
  assert.equal((await guest(first.cookie)).person.id, first.person.id);
  assert.equal((await guest(first.cookie, "203.0.113.10")).person.id, first.person.id, "VPN/IP changes do not reset personal identity");
  assert.notEqual((await guest(`${first.cookie}tampered`)).person.id, first.person.id);
  assert.notEqual((await guest("__Host-scaffold_guest=chosen-by-client")).person.id, first.person.id);
  assert.equal((await guest(first.cookie, "203.0.113.99, 198.51.100.5")).person.ip, "198.51.100.5", "three measured Render hops select the real client, ignoring forged prefixes");
  for (let i=0; i<4; i++) { await api.finish(await reserve(first.person), "completed"); await age(); }
  await blocked(() => reserve(first.person), "daily_limit");
  await api.finish(await reserve(second.person), "completed");
  console.log("PASS: first-time visitors sharing an IP have separate persistent signed identities and allowances");

  await reset();
  const claims = {sub:"verified-teacher", email:"teacher@example.com", email_verified:true};
  const googleTeacher = api.actorFromClaims(claims);
  assert.equal(googleTeacher.kind,"google"); assert.equal(googleTeacher.admin,false);
  assert.equal(first.person.kind,"guest");
  assert.throws(() => api.actorFromClaims({...claims,email_verified:false}));
  await api.finish(await reserve(googleTeacher),"failed"); await age();
  for (let i=0;i<6;i++) { await api.finish(await reserve(api.actorFromClaims(claims)),"completed"); await age(); }
  await assert.rejects(() => reserve(api.actorFromClaims(claims)),e => e.reason === "daily_limit" && /6 successful generations/.test(e.message));
  for (let i=0;i<4;i++) { await api.finish(await reserve(first.person),"completed"); await age(); }
  await assert.rejects(() => reserve(first.person),e => e.reason === "daily_limit" && /4 successful generations/.test(e.message));
  console.log("PASS: verified Google accounts get six successful generations across devices; guests stay at four and failures do not count");


  await reset();
  const teacher = actor(), fingerprint = "same-lesson";
  for (let i=0; i<5; i++) { await api.finish(await reserve(teacher, "school", randomUUID(), fingerprint), "failed"); await age(); }
  await api.finish(await reserve(teacher, "school", randomUUID(), fingerprint), "completed");
  const totals = (await pool.query("SELECT calls, tokens FROM beta_usage_totals WHERE bucket='lifetime'")).rows[0];
  assert.equal(Number(totals.calls), 6); assert.equal(Number(totals.tokens), 600);
  await blocked(() => reserve(teacher, "school", randomUUID(), fingerprint), "duplicate");
  console.log("PASS: failures release personal allowance and allow retries; global spend reservations are retained");

  await reset();
  const pending = actor();
  const id = await reserve(pending);
  await blocked(() => reserve(pending), "in_flight");
  await api.finish(id, "failed");
  await blocked(() => reserve(pending), "cooldown");
  const duplicateKey = randomUUID();
  await age(); await api.finish(await reserve(pending, "school", duplicateKey), "failed"); await age();
  await blocked(() => reserve(pending, "school", duplicateKey), "duplicate");
  await pool.query("UPDATE beta_generation_requests SET finished_at=NULL, started_at=now()-interval '10 minutes'");
  assert.ok(await reserve(pending), "abandoned leases do not consume personal allowance forever");
  console.log("PASS: in-flight, cooldown, idempotency, and expired-lease safeguards");

  await reset();
  const oldDaily = api.beta.ipDailyLimit; api.beta.ipDailyLimit=2;
  await api.finish(await reserve(actor()), "failed"); await api.finish(await reserve(actor()), "failed");
  await blocked(() => reserve(actor()), "ip_limit"); api.beta.ipDailyLimit=oldDaily;
  console.log("PASS: resetting guest cookies cannot bypass the separate shared-network attempt limit");

  for (const [bucket, field, reason] of [
    ["day", "calls", "global_daily_ceiling"], ["lifetime", "calls", "global_lifetime_ceiling"],
    ["day", "tokens", "global_daily_ceiling"], ["lifetime", "tokens", "global_lifetime_ceiling"],
  ]) {
    await reset();
    const name = bucket === "day" ? `day:${new Date().toISOString().slice(0,10)}` : "lifetime";
    const value = field === "calls" ? (bucket === "day" ? api.beta.globalDailyLimit : api.beta.globalLifetimeLimit) : (bucket === "day" ? api.beta.globalDailyTokens : api.beta.globalLifetimeTokens);
    await pool.query(`INSERT INTO beta_usage_totals(bucket, ${field}) VALUES ($1,$2)`, [name, value]);
    await blocked(() => reserve(actor()), reason);
    await blocked(() => reserve(actor(randomUUID(), true)), reason);
    assert.equal(Number((await pool.query("SELECT count(*) AS n FROM beta_generation_requests")).rows[0].n), 0);
  }
  console.log("PASS: daily/lifetime call and token ceilings remain enforced, including administrators");

  await reset();
  const concurrent = await Promise.allSettled(Array.from({length:4}, () => reserve(actor())));
  assert.equal(concurrent.filter(x=>x.status==="fulfilled").length, 3);
  assert.equal(concurrent.find(x=>x.status==="rejected").reason.reason, "capacity");
  process.env.GENERATION_ENABLED="false"; await blocked(() => reserve(actor()), "disabled"); process.env.GENERATION_ENABLED="true";
  console.log("PASS: serialized admission, concurrency ceiling, and kill switch");

  const options = () => ({model:"test", maxTokens:100, systemPrompt:"test", userPrompt:randomUUID(), actor:actor(), ip:"school", requestKey:randomUUID(), feature:"lesson-plan", validate(value) { if (value?.valid !== true) throw Error("invalid schema"); return value; }});
  for (const status of [401,403,429,500,undefined]) {
    await reset(); globalThis.providerStub = async () => { globalThis.providerCalls++; throw {status}; };
    await assert.rejects(() => api.callOpenAIForJSON(options()), e => e instanceof api.GenerationServiceError && e.providerStatus === status);
    assert.equal(globalThis.providerCalls,1);
    assert.equal((await pool.query("SELECT outcome FROM beta_generation_requests")).rows[0].outcome,"failed");
    assert.equal(Number((await pool.query("SELECT calls FROM beta_usage_totals WHERE bucket='lifetime'")).rows[0].calls),1);
  }
  for (const content of [undefined, "{broken", '{}']) {
    await reset(); globalThis.providerStub = async () => ({choices:[{message:{content}}], usage:{prompt_tokens:10, completion_tokens:10,total_tokens:20}});
    await assert.rejects(() => api.callOpenAIForJSON(options()), e => e.reason === "invalid_output");
    assert.equal((await pool.query("SELECT outcome FROM beta_generation_requests")).rows[0].outcome,"failed");
  }
  await reset(); globalThis.providerStub = async () => ({choices:[{message:{content:'{"valid":true}'}}]});
  assert.deepEqual(await api.callOpenAIForJSON(options()), {valid:true});
  assert.equal((await pool.query("SELECT outcome FROM beta_generation_requests")).rows[0].outcome,"completed");
  await reset();
  const originalQuery = pool.query;
  let failFinalization = true;
  pool.query = function(...args) {
    if (failFinalization && typeof args[0] === "string" && args[0].startsWith("UPDATE beta_generation_requests SET finished_at") && args[1]?.[1] === "completed") {
      failFinalization = false;
      return Promise.reject(Error("simulated finalization outage"));
    }
    return originalQuery.apply(this,args);
  };
  try { await assert.rejects(() => api.callOpenAIForJSON(options()), /simulated finalization outage/); }
  finally { pool.query = originalQuery; }
  assert.equal((await pool.query("SELECT outcome FROM beta_generation_requests")).rows[0].outcome,"failed");
  console.log("PASS: provider errors, timeouts, malformed JSON and invalid schemas do not consume personal allowance");

  // Exercise the real HTTP app, CORS, and both routes with a provider stub.
  await new Promise(resolve => server.close(resolve));
  server = api.app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening",resolve));
  const httpBase = `http://127.0.0.1:${server.address().port}`;
  const config = await fetch(`${httpBase}/api/access/config`, {headers:{Origin:"https://scaffolded.app"}});
  const accessConfig = await config.json();
  assert.equal(accessConfig.dailyLimit,4); assert.equal(accessConfig.accountDailyLimit,6);
  assert.equal(config.headers.get("access-control-allow-credentials"),"true");
  assert.equal(config.headers.get("access-control-allow-origin"),"https://scaffolded.app");
  assert.match(config.headers.get("access-control-expose-headers"),/Retry-After/);
  assert.match(config.headers.get("set-cookie"),/^__Host-scaffold_guest=/);
  const { OAuth2Client } = require("google-auth-library");
  const originalVerify = OAuth2Client.prototype.verifyIdToken;
  const testToken = "A".repeat(120);
  OAuth2Client.prototype.verifyIdToken = async function({idToken,audience}) {
    assert.equal(idToken,testToken); assert.equal(audience,process.env.GOOGLE_CLIENT_ID);
    return {getPayload:()=>claims};
  };
  try {
    const signedIn = await fetch(`${httpBase}/api/access/validate`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${testToken}`},body:"{}"});
    assert.equal(signedIn.status,200);
    assert.deepEqual(await signedIn.json(),{valid:true,admin:false,dailyLimit:6});
  } finally { OAuth2Client.prototype.verifyIdToken = originalVerify; }
  console.log("PASS: sign-in API reports six generations for a server-verified regular Google account");

  for (const [route, body] of [
    ["lesson-plan", {topic:"Reading evidence",gradeLevel:"Grade 4",languageSupportLevel:"3",notes:"Students choose a text detail but need help explaining how it supports an inference."}],
    ["classroom-copilot", {gradeLevel:"Grade 4",languageSupportLevel:"3",need:"Students can find text details but need help explaining their reading inference."}],
  ]) {
    await reset(); globalThis.providerStub = async () => { throw {status:429}; };
    const response = await fetch(`${httpBase}/api/${route}/generate`,{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":randomUUID(),Origin:"https://scaffolded.app"},body:JSON.stringify(body)});
    assert.equal(response.status,503);
    const error=await response.json(); assert.equal(error.code,"provider_capacity"); assert.match(error.error,/does not use your personal allowance/);
    assert.equal((await pool.query("SELECT outcome FROM beta_generation_requests")).rows[0].outcome,"failed");
  }
  await runPathwayHttpChecks({ api, pool, httpBase, claims, OAuth2Client, testToken, reset, age, googleTeacher, reserve });
  console.log("PASS: real HTTP routes return actionable provider errors and support credentialed CORS");
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
  await rm(temporary,{recursive:true,force:true});
}
