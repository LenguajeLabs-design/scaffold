import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axe from "axe-core";
import { chromium } from "playwright";

// Run after building artifacts/speak-your-lesson. All content is fictional and
// every API call is answered here; nothing reaches a live service.
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(workspace, "artifacts/speak-your-lesson/dist/public");
const screenshots = path.join(workspace, "test-results/welcome-back");
await mkdir(screenshots, { recursive: true });
const { build } = createRequire(path.join(workspace, "artifacts/api-server/package.json"))("esbuild");
const load = async (contents) => {
  const built = await build({
    stdin: { contents, resolveDir: workspace }, bundle: true, platform: "node", format: "esm", write: false,
    alias: { "@": path.join(workspace, "artifacts/speak-your-lesson/src") },
    define: { "import.meta.env": "{}" },
  });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
};
const { DEMO_LESSON_PLAN: sample, planToAskAbout, carriedNote, withCarriedNote, planningWeek, observations, checkPlanningScope } = await load(`
  export * from "./artifacts/speak-your-lesson/src/data/demo-lesson.ts";
  export * from "./artifacts/speak-your-lesson/src/lib/welcome-back.ts";
  export * from "./artifacts/speak-your-lesson/src/lib/plan-weeks.ts";
  export { observations } from "./artifacts/speak-your-lesson/src/lib/lesson-check-in.ts";
  export { checkPlanningScope } from "./artifacts/api-server/src/lib/scope-guard.ts";
`);

const local = (...parts) => new Date(...parts);
const at = (date) => ({ savedAt: date.toISOString() });
assert.equal(planToAskAbout([]), undefined);
assert.equal(planToAskAbout([{ savedAt: "not a date" }]), undefined);
assert.equal(planToAskAbout([at(local(2026, 11, 21, 8))], local(2026, 11, 21, 20)), undefined, "a plan made today isn't taught yet");
assert.ok(planToAskAbout([at(local(2026, 11, 20, 23))], local(2026, 11, 21, 7)), "planned last night, back this morning");
assert.equal(planToAskAbout([at(local(2026, 11, 21, 8)), at(local(2026, 11, 14))], local(2026, 11, 21, 20)), undefined, "only the newest plan is asked about");
assert.equal(planningWeek(local(2026, 11, 20, 23)), "2026-12-14", "Sunday belongs to the week before");
assert.equal(planningWeek(local(2026, 11, 21, 0)), "2026-12-21");
assert.equal(planningWeek(local(2027, 0, 1)), "2026-12-28");
for (const observation of observations) {
  const note = carriedNote(observation.choice, observation);
  assert.equal(checkPlanningScope(note).allowed, true, note);
  assert.equal(withCarriedNote("", note), note);
  const withOwn = withCarriedNote("My own words.", note);
  assert.equal(withOwn, `${note}\nMy own words.`);
  assert.equal(withCarriedNote(withOwn, "New.", note), "New.\nMy own words.");
}

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => {
  let file = path.join(output, path.normalize(decodeURIComponent(new URL(req.url, "http://localhost").pathname)));
  if ((await stat(file).catch(() => null))?.isDirectory()) file = path.join(file, "index.html");
  const body = await readFile(file).catch(() => null);
  res.writeHead(body ? 200 : 404, { "Content-Type": mime[path.extname(file)] ?? "application/octet-stream" }).end(body ?? "");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
const plan = (days, extra = {}) => ({
  id: "33333333-3333-4333-8333-333333333333", savedAt: daysAgo(days), title: sample.title,
  gradeLevel: "Grade 4", languageSupportLevel: "4", topic: "Character actions", lesson: sample, ...extra,
});

async function open(saved, { storage = {}, viewport = { width: 390, height: 844 }, query = "" } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const events = [], submitted = [], errors = [];
  await context.addInitScript(({ saved, storage }) => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    if (!localStorage.getItem("scaffold-lesson-library")) localStorage.setItem("scaffold-lesson-library", JSON.stringify(saved));
    for (const [key, value] of Object.entries(storage)) if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, { saved, storage });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/access/config") return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/lesson-plan/generate") {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({ json: { ...sample, title: "The next lesson" } });
    }
    if (url.pathname === "/api/events") events.push(route.request().postDataJSON());
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/planner/${query}`);
  await page.getByTestId("input-topic").waitFor();
  return {
    context, page, submitted, events, errors, card: page.getByTestId("welcome-back"),
    counted: (name) => events.filter(({ event }) => event === name).length,
    stored: () => page.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library"))),
  };
}
async function audit(page, label) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((n) => n.target) })));
  assert.deepEqual(violations.filter((v) => ["serious", "critical"].includes(v.impact) || v.id === "heading-order"), [], label);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no sideways scrolling`);
}

async function returningTeacher() {
  const s = await open([plan(8)]);
  const { page, card } = s;
  await card.getByRole("heading", { name: "How did your last lesson go?" }).waitFor();
  assert.ok((await card.boundingBox()).y < 844, "the question is on the first phone screen");
  await page.screenshot({ path: path.join(screenshots, "question-phone.png") });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await audit(page, `question ${width}px`);
  }
  await page.screenshot({ path: path.join(screenshots, "question-laptop.png") });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await audit(page, "question 320px, 200% text");
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page.setViewportSize({ width: 390, height: 844 });

  await page.getByTestId("input-topic").fill("My lesson focus");
  await page.getByTestId("input-notes").fill("My own notes.");
  await card.getByRole("button", { name: "Used the frame and added their own idea" }).press("Enter");
  const result = card.getByRole("heading", { name: "Your next lesson starts from here" });
  await result.waitFor();
  assert.ok(await result.evaluate((node) => node === document.activeElement), "focus follows the answer");
  assert.match(await card.innerText(), /Suggested: Hold support/);
  assert.equal(await page.getByTestId("input-topic").inputValue(), "My lesson focus", "a focus the teacher already has is kept");
  assert.match(await page.getByTestId("input-notes").inputValue(), /^In my last lesson, .*own idea\..*support available\.\nMy own notes\.$/);
  const saved = (await s.stored())[0];
  assert.deepEqual(Object.keys(saved.planSettings.checkIn).sort(), ["choice", "date"], "the observation itself isn't stored");
  assert.equal(saved.planSettings.checkIn.choice, "hold");
  assert.deepEqual(saved.lesson, sample, "the last plan is unchanged");
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(screenshots, "answered-phone.png") });
  await audit(page, "answered");

  await card.getByRole("button", { name: "Change my answer" }).press("Enter");
  assert.equal(await page.getByTestId("input-notes").inputValue(), "My own notes.");
  await card.getByRole("button", { name: "Copied the frame or model without their own idea" }).click();
  assert.match(await card.innerText(), /Suggested: Increase support/);
  await card.getByRole("button", { name: "Plan the next lesson" }).press("Enter");
  assert.ok(await page.getByTestId("input-topic").evaluate((node) => node === document.activeElement));
  await page.getByTestId("input-topic").fill("Comparing two characters");
  assert.equal(s.submitted.length, 0, "answering never calls the model");
  await page.getByRole("button", { name: "Create my support plan" }).click();
  await page.getByRole("heading", { name: "The next lesson", exact: true }).first().waitFor();
  const [request] = s.submitted;
  assert.equal(request.gradeLevel, "Grade 4");
  assert.equal(request.languageSupportLevel, "4");
  assert.equal(request.topic, "Comparing two characters");
  assert.match(request.notes, /copied the frame.*\nMy own notes\./s);
  assert.ok(!request.notes.includes("added their own idea."), "the changed answer is gone");
  assert.equal((await s.stored()).length, 2);
  await page.waitForTimeout(200);
  assert.equal(s.counted("welcome_back_viewed"), 1);
  assert.equal(s.counted("welcome_back_answered"), 2);
  assert.equal(s.counted("plan_in_new_week"), 1);
  assert.equal(s.counted("first_plan_created"), 0);
  for (const body of s.events) assert.deepEqual(Object.keys(body).filter((key) => !["event", "surface"].includes(key)), [], "events carry only a name and a screen");
  assert.ok(!/hold|increase|copied the|own idea|2026-/.test(JSON.stringify(s.events)));

  // A plan made today isn't asked about, and a second plan this week isn't counted again.
  await page.reload();
  await page.getByTestId("input-topic").waitFor();
  assert.equal(await card.count(), 0);
  await page.getByTestId("input-notes").fill("Students retell but don't explain.");
  await page.getByRole("button", { name: "Create my support plan" }).click();
  await page.getByRole("heading", { name: "The next lesson", exact: true }).first().waitFor();
  await page.waitForTimeout(200);
  assert.equal(s.counted("plan_in_new_week"), 1);
  assert.deepEqual(s.errors, []);
  await s.context.close();
}

async function otherPaths() {
  const fresh = await open([]);
  assert.equal(await fresh.card.count(), 0);
  await fresh.page.getByText("Take student materials and your plan to class.").waitFor();
  await fresh.page.getByTestId("input-notes").fill("Students retell but don't explain.");
  await fresh.page.getByRole("button", { name: "Create my support plan" }).click();
  await fresh.page.getByRole("heading", { name: "The next lesson", exact: true }).first().waitFor();
  await fresh.page.waitForTimeout(200);
  assert.equal(fresh.counted("first_plan_created"), 1);
  assert.equal(fresh.counted("plan_in_new_week"), 0);
  await fresh.context.close();

  const answered = await open([plan(3, { planSettings: { checkIn: { choice: "fade", date: "2026-12-10" } } })]);
  assert.match(await answered.card.innerText(), /Last time you chose Fade support/);
  await answered.card.getByRole("button", { name: "Start from that choice" }).click();
  assert.match(await answered.page.getByTestId("input-notes").inputValue(), /^For the next lesson, I want to try less written prompting\.$/);
  assert.equal(await answered.page.getByTestId("input-topic").inputValue(), "Character actions");
  assert.equal((await answered.stored())[0].planSettings.checkIn.date, "2026-12-10", "reusing a choice doesn't re-date it");
  await answered.context.close();

  const notTaught = await open([plan(1)]);
  await notTaught.card.getByRole("button", { name: "I haven't taught it yet" }).click();
  await notTaught.page.getByRole("heading", { name: sample.title, exact: true }).first().waitFor();
  assert.equal(notTaught.counted("welcome_back_answered"), 0);
  await notTaught.context.close();

  const other = await open([plan(1)]);
  await other.card.getByRole("button", { name: "Plan something else" }).press("Enter");
  assert.equal(await other.card.count(), 0);
  assert.ok(await other.page.getByTestId("input-topic").evaluate((node) => node === document.activeElement));
  assert.equal(await other.page.getByTestId("input-notes").inputValue(), "");
  await other.context.close();
}

try {
  await Promise.all([returningTeacher(), otherPaths()]);
  console.log("PASS: returning teachers are asked about their newest past plan, one tap carries it into an editable next request, other paths stay open, and only anonymous counts are sent.");
} finally {
  await browser.close();
  server.close();
}
