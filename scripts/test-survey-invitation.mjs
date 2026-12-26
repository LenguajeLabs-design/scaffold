import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import axe from "axe-core";
import { chromium } from "playwright";
import { createFakeShareApi } from "./fake-share-api.mjs";

// Run after building artifacts/speak-your-lesson. All content is fictional and
// every API call is answered here; nothing reaches a live service or the survey.
const SURVEY = "https://forms.gle/Z1mp6eXSXDLXZEND7";
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(workspace, "artifacts/speak-your-lesson/dist/public");
const screenshots = path.join(workspace, "test-results/survey-invitation");
await mkdir(screenshots, { recursive: true });
const { build } = createRequire(path.join(workspace, "artifacts/api-server/package.json"))("esbuild");
const built = await build({
  entryPoints: [path.join(workspace, "artifacts/speak-your-lesson/src/data/demo-lesson.ts")],
  bundle: true, platform: "node", format: "esm", write: false,
});
const { DEMO_LESSON_PLAN: sample } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);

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

async function open({ saved = [], viewport = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
  const events = [], errors = [], shares = createFakeShareApi();
  await context.addInitScript((saved) => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    if (saved.length && !localStorage.getItem("scaffold-lesson-library")) localStorage.setItem("scaffold-lesson-library", JSON.stringify(saved));
    window.print = () => { window.__prints = (window.__prints ?? 0) + 1; };
  }, saved);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "forms.gle") return route.fulfill({ contentType: "text/html", body: "<title>Survey</title>" });
    if (url.pathname === "/api/access/config") return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/lesson-plan/generate") return route.fulfill({ json: sample });
    if (url.pathname === "/api/events") events.push(route.request().postDataJSON());
    if (await shares.handle(route, url)) return;
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/planner/`);
  await page.getByTestId("input-topic").waitFor();
  return {
    context, page, events, errors,
    prompt: page.getByTestId("survey-prompt"), quiet: page.getByTestId("feedback-invitation"),
    counted: (name) => events.filter(({ event }) => event === name).length,
    async makePlan() {
      await page.getByTestId("input-notes").fill("Students retell but don't explain.");
      await page.getByRole("button", { name: "Create my support plan" }).click();
      await page.getByRole("heading", { name: sample.title, exact: true }).first().waitFor();
    },
  };
}
async function audit(page, label) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"] })).violations.map(({ id, impact, nodes }) => ({ id, impact, targets: nodes.map((n) => n.target) })));
  assert.deepEqual(violations.filter((v) => ["serious", "critical"].includes(v.impact) || v.id === "heading-order"), [], label);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no sideways scrolling`);
}
async function inView(locator, label) {
  const box = await locator.boundingBox();
  const height = await locator.evaluate(() => innerHeight);
  assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${label}: visible without scrolling`);
}

async function afterPrinting() {
  const s = await open();
  const { page, prompt, quiet } = s;
  await s.makePlan();
  await quiet.waitFor();
  assert.equal(await prompt.count(), 0, "nothing is asked before the plan is used");
  await page.getByRole("button", { name: "Copy sentence frames" }).click();
  await page.waitForTimeout(100);
  assert.equal(await prompt.count(), 0, "copying one part isn't finishing");
  await page.getByRole("button", { name: "Print student page" }).click();
  await prompt.waitFor();
  assert.equal(await page.evaluate(() => window.__prints), 1);
  assert.equal(await quiet.count(), 0, "only one invitation at a time");
  await page.waitForTimeout(300);
  await prompt.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(screenshots, "after-print-phone.png") });
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await audit(page, `prompt ${width}px`);
    const [button, card] = await Promise.all([page.getByRole("button", { name: "Edit plan" }).boundingBox(), prompt.boundingBox()]);
    assert.ok(card.y >= button.y + button.height, `${width}px: the prompt sits under the plan actions`);
  }
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(screenshots, "after-print-laptop.png") });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await audit(page, "prompt 320px, 200% text");
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page.emulateMedia({ media: "print" });
  assert.equal(await prompt.isVisible(), false, "never printed");
  await page.emulateMedia({ media: "screen" });

  const link = prompt.getByRole("link", { name: /Take the survey/ });
  assert.equal(await link.getAttribute("href"), SURVEY, "nothing is added to the survey address");
  const [survey] = await Promise.all([s.context.waitForEvent("page"), link.press("Enter")]);
  assert.equal(survey.url(), SURVEY);
  await survey.close();
  await page.waitForTimeout(200);
  assert.equal(await prompt.count(), 0);
  assert.equal(s.counted("feedback_survey_clicked"), 1);
  for (const body of s.events.filter(({ event }) => event.startsWith("feedback_"))) assert.deepEqual(Object.keys(body).filter((key) => !["event", "surface"].includes(key)), []);

  await page.getByRole("button", { name: "Copy plan" }).click();
  await page.reload();
  await page.getByTestId("input-topic").waitFor();
  await s.makePlan();
  await page.getByRole("button", { name: "Copy plan" }).click();
  await page.waitForTimeout(200);
  assert.equal(await prompt.count(), 0, "asked once, even on a later plan");
  assert.equal(await quiet.count(), 0);
  assert.deepEqual(s.errors, []);
  await s.context.close();
}

async function copyingWhileScrolled() {
  const s = await open();
  const { page, prompt } = s;
  await s.makePlan();
  await page.locator("#lesson-flow").evaluate((node) => node.scrollIntoView());
  await page.locator('.lesson-result-actions[data-docked="true"]').waitFor();
  await page.getByRole("button", { name: "Copy plan" }).click();
  await prompt.waitFor();
  await page.waitForTimeout(300);
  await inView(prompt, "docked prompt");
  await page.screenshot({ path: path.join(screenshots, "after-copy-phone.png") });
  await audit(page, "docked prompt");
  await prompt.getByRole("button", { name: "No thanks" }).click();
  assert.equal(await prompt.count(), 0);
  assert.equal(s.counted("feedback_survey_clicked"), 0);
  assert.deepEqual(s.errors, []);
  await s.context.close();
}

async function sharing() {
  const s = await open({ viewport: { width: 1440, height: 900 } });
  const { page, prompt } = s;
  await s.makePlan();
  const share = page.getByRole("button", { name: "Share", exact: true });
  await share.click();
  await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
  await page.getByRole("button", { name: "Copy link" }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  assert.equal(await prompt.count(), 0, "closing without sharing isn't sharing");
  await share.click();
  await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
  await page.getByRole("button", { name: "Copy link" }).click();
  await page.waitForTimeout(100);
  assert.equal(await prompt.count(), 0, "waits until the share window closes");
  await page.keyboard.press("Escape");
  await prompt.waitFor();
  assert.deepEqual(s.errors, []);
  await s.context.close();
}

async function returningTeacher() {
  const saved = [{ id: "33333333-3333-4333-8333-333333333333", savedAt: new Date(Date.now() - 8 * 86_400_000).toISOString(), title: "Last week's lesson", gradeLevel: "Grade 4", languageSupportLevel: "4", topic: "Character actions", lesson: sample }];
  const s = await open({ saved });
  await s.page.getByTestId("welcome-back").waitFor();
  await s.makePlan();
  await s.page.getByRole("button", { name: "Copy plan" }).click();
  await s.page.waitForTimeout(200);
  assert.equal(await s.prompt.count(), 0, "not asked two things in one visit");
  await s.quiet.waitFor();
  await s.page.reload();
  await s.page.getByTestId("input-topic").waitFor();
  assert.equal(await s.page.getByTestId("welcome-back").count(), 0);
  await s.makePlan();
  await s.page.getByRole("button", { name: "Copy plan" }).click();
  await s.prompt.waitFor();
  await s.context.close();
}

try {
  await Promise.all([afterPrinting(), copyingWhileScrolled(), sharing(), returningTeacher()]);
  console.log("PASS: teachers are invited to the survey once, after printing, copying or sharing, never beside the last-lesson question, and nothing about the plan goes with them.");
} finally {
  await browser.close();
  server.close();
}
