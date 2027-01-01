import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { runAccessibilityChecks } from "./accessibility-checks.mjs";
import { runLessonXrayChecks } from "./lesson-xray-checks.mjs";
import { runCheckInChecks } from "./check-in-checks.mjs";
import { runPrivacyChecks } from "./privacy-checks.mjs";
import { runGradeRangeChecks } from "./grade-range-checks.mjs";
import { runTopicPrivacyChecks } from "./topic-privacy-checks.mjs";
import { runTeachingFrameChecks } from "./teaching-frame-checks.mjs";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(workspace, "artifacts/speak-your-lesson/dist/public");
const screenshots = path.resolve(workspace, process.env.PLANNER_SCREENSHOTS_DIR || "test-results/feedback");
const requireApi = createRequire(path.join(workspace, "artifacts/api-server/package.json"));
const { build } = requireApi("esbuild");
const bundled = await build({
  entryPoints: [path.join(workspace, "artifacts/speak-your-lesson/src/data/demo-lesson.ts")],
  bundle: true, platform: "node", format: "esm", write: false,
});
const { DEMO_LESSON_PLAN } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
// Omit newer optional fields deliberately: spreading the completed sample alone
// would stop testing plans saved before those fields existed.
const { scaffoldSummary: _summary, instructionalReasoning: _reasoning, ...legacyFields } = DEMO_LESSON_PLAN;
const legacy = { ...legacyFields, title: "Legacy science plan", contentObjective: `${"Students will connect observations, compare explanations, and justify their reasoning with a relevant detail. ".repeat(3)}They retain the final decision about which explanation is best supported.` };
const generated = {
  ...DEMO_LESSON_PLAN, title: "Submitted Grade 5 support plan",
  scaffoldSummary: "Have students justify their own interpretation with one text detail during partner rehearsal.",
  instructionalReasoning: {
    judgmentStatus: "supported",
    classroomEvidence: "Students locate a detail but do not explain its connection to an interpretation.",
    likelyBarrier: "The link between interpretation and evidence needs rehearsal.",
    evidenceToGather: "Ask a student to explain why their selected detail supports their interpretation.",
    studentOwnedWork: "Students choose the action, interpretation, and supporting detail.",
    fadeWhen: "Remove the complete frame when students independently justify their interpretation with a relevant detail.",
    changeOrIncreaseWhen: "If a student cannot locate a relevant detail, check text understanding and add a focused reread.",
  },
};
// Read rendered colors so alpha placeholders and themed controls are checked too.
async function checkBrandContrast(page, plan = false) {
  const measurements = await page.evaluate((plan) => {
    const context = document.createElement("canvas").getContext("2d");
    function rgb(color, background = "white") {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = "white";
      context.fillRect(0, 0, 1, 1);
      context.fillStyle = background;
      context.fillRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }
    function luminance(color, background) {
      const values = rgb(color, background).map((value) => {
        value /= 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
    }
    const pairs = plan ? [
      ["copy action", ".lesson-result-copy", ".lesson-result-materials"],
      ["primary print action", ".lesson-result-materials-heading button", ".lesson-result-materials-heading button"],
      ["materials icon", ".lesson-result-materials-heading h2 svg"],
      ["goal icon", '#plan-overview [data-field="contentObjective"] h3 svg'],
      ["language icon", '#plan-overview [data-field="languageObjective"] h3 svg'],
      ["flow icon", ".lesson-result-flow > h2 > svg"],
    ] : [
      ["body text", "#classroom-need-guidance", ".planner-surface"],
      ["step label", ".planner-kicker", ".planner-page"],
      ["title accent", ".planner-title > span", ".planner-page"],
      ["placeholder", '[data-testid="input-notes"]', '[data-testid="input-notes"]', "placeholder"],
      ["input boundary", '[data-testid="input-notes"]', '[data-testid="input-notes"]', "border"],
    ];
    return pairs.map(([name, selector, backgroundSelector, kind]) => {
      const element = document.querySelector(selector);
      const style = getComputedStyle(element, kind === "placeholder" ? "::placeholder" : null);
      const foreground = kind === "border" ? style.borderTopColor : style.color;
      const background = getComputedStyle(backgroundSelector ? document.querySelector(backgroundSelector) : element).backgroundColor;
      const a = luminance(foreground, background), b = luminance(background);
      return { name, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), minimum: kind === "border" ? 3 : 4.5 };
    });
  }, plan);
  for (const { name, ratio, minimum } of measurements) assert.ok(ratio >= minimum, `${name}: ${ratio.toFixed(2)}:1 contrast (minimum ${minimum}:1)`);
  console.log(`PASS: rendered brand contrast (${measurements.map(({ name, ratio }) => `${name} ${ratio.toFixed(2)}:1`).join(", ")})`);
}

const entries = [
  { id: "legacy-1", savedAt: "2026-11-28T04:00:00Z", title: legacy.title, gradeLevel: "Grade 4", languageSupportLevel: "1", topic: "Reading evidence", lesson: legacy },
  { id: "legacy-2", savedAt: "2026-11-27T04:00:00Z", title: "Grade 5 writing plan", gradeLevel: "Grade 5", languageSupportLevel: "4", topic: "Writing explanations", lesson: { ...legacyFields, title: "Grade 5 writing plan" } },
];

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain" };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let filename = path.resolve(output, `.${decodeURIComponent(url.pathname)}`);
    if (filename !== output && !filename.startsWith(`${output}${path.sep}`)) { res.writeHead(404).end(); return; }
    const info = await stat(filename).catch(() => null);
    if (info?.isDirectory()) {
      if (!url.pathname.endsWith("/")) { res.writeHead(301, { Location: `${url.pathname}/${url.search}` }).end(); return; }
      filename = path.join(filename, "index.html");
    }
    const body = await readFile(filename).catch(() => null);
    res.writeHead(body ? 200 : 404, { "Content-Type": `${mime[path.extname(filename)] ?? "application/octet-stream"}; charset=utf-8` });
    res.end(body ?? await readFile(path.join(output, "404.html")));
  } catch (error) { res.writeHead(500).end(String(error)); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  for (const [route, title] of [["/", "Scaffold |"], ["/planner/", "Lesson Planner |"], ["/classroom-copilot/", "Classroom Copilot |"], ["/about/", "About and Methodology |"]]) {
    const response = await fetch(`${origin}${route}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes(`<title>${title}`), route);
    assert.ok(html.includes('property="og:image"'));
    assert.ok(html.includes('name="twitter:card"'));
    assert.ok(!html.includes("maximum-scale"));
    assert.equal((html.match(/name="description"/g) ?? []).length, 1);
  }
  const missing = await fetch(`${origin}/not-a-real-page`);
  assert.equal(missing.status, 404);
  assert.ok((await missing.text()).includes('content="noindex, follow"'));
  assert.ok((await (await fetch(`${origin}/robots.txt`)).text()).includes("sitemap.xml"));
  assert.ok(!(await (await fetch(`${origin}/sitemap.xml`)).text()).includes("landing-preview"));
  const social = await readFile(path.join(output, "scaffold-social.png"));
  assert.equal(social.readUInt32BE(16), 1200);
  assert.equal(social.readUInt32BE(20), 630);

  browser = await chromium.launch({ headless: true });
  await runTopicPrivacyChecks({ browser, origin, lesson: DEMO_LESSON_PLAN });
  await runTeachingFrameChecks({ browser, origin, sample: DEMO_LESSON_PLAN });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  await context.addInitScript((saved) => {
    if (!localStorage.getItem("scaffold-lesson-library")) localStorage.setItem("scaffold-lesson-library", JSON.stringify(saved));
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    window.__copied = [];
    window.__printTargets = [];
    window.print = () => window.__printTargets.push(document.querySelector(".planner-page").dataset.printTarget);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => window.__copied.push(text) },
    });
  }, entries);
  let releaseGeneration;
  let submitted;
  let requireAccessCode = false;
  let generationFailure = null;
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith("/api/")) {
      if (url.origin === origin) await route.continue();
      else await route.abort();
      return;
    }
    if (url.pathname === "/api/access/config") { await route.fulfill({ json: { requireAccessCode } }); return; }
    if (/\/(lesson-plan|classroom-copilot)\/generate$/.test(url.pathname) && generationFailure) {
      assert.ok(route.request().headers()["idempotency-key"]);
      await route.fulfill(generationFailure); return;
    }
    if (url.pathname === "/api/lesson-plan/generate") {
      submitted = route.request().postDataJSON();
      await new Promise((resolve) => { releaseGeneration = resolve; });
      await route.fulfill({ json: generated }); return;
    }
    await route.fulfill({ status: 204 });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.setDefaultNavigationTimeout(20_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir(screenshots, { recursive: true });
  const samplePage = await context.newPage();
  samplePage.on("pageerror", (error) => errors.push(error.message));
  await samplePage.goto(`${origin}/`);
  await samplePage.getByRole("button", { name: "Open the complete sample", exact: true }).click();
  const sampleResults = samplePage.getByTestId("section-results");
  await sampleResults.getByRole("heading", { name: DEMO_LESSON_PLAN.title, exact: true }).waitFor();
  await samplePage.waitForFunction(() => {
    const rect = document.querySelector('[data-testid="request-summary"]').getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight;
  });
  assert.equal(await samplePage.locator("h1:visible").count(), 1);
  assert.equal(await samplePage.locator("h1:visible").innerText(), DEMO_LESSON_PLAN.title);
  assert.equal(await samplePage.getByTestId("input-notes").first().isVisible(), false, "request form starts collapsed");
  assert.deepEqual(await sampleResults.locator("#plan-supports, #plan-overview, #lesson-flow, #plan-assessment, #plan-rationale").evaluateAll((nodes) => nodes.map((node) => node.id)), ["plan-supports", "plan-overview", "lesson-flow", "plan-assessment", "plan-rationale"]);
  assert.equal(await sampleResults.locator("#plan-rationale").evaluate((node) => node.open), false);
  assert.ok(!/\blevel\s*[1-6]|planning diagnosis|evidence judgment|canonical/i.test(await samplePage.getByRole("main").innerText()));
  await checkBrandContrast(samplePage, true);
  await samplePage.screenshot({ path: path.join(screenshots, "plan-page-top-desktop.png") });
  await samplePage.getByRole("button", { name: "Edit your request", exact: true }).press("Enter");
  await samplePage.waitForFunction(() => document.activeElement?.getAttribute("data-testid") === "input-topic");
  assert.match(await samplePage.getByTestId("select-grade-level").first().innerText(), /Grade 4/, "sample request retains its grade");
  assert.match(await samplePage.getByTestId("select-language-support-level").first().innerText(), /Targeted language support/, "sample request retains its support setting");
  await samplePage.getByTestId("select-grade-level").first().press("ArrowDown");
  await samplePage.getByRole("option", { name: "Grade 4", exact: true }).press("Escape");
  assert.equal(await samplePage.getByTestId("input-notes").first().isVisible(), true, "Escape in a select closes the select, not the request editor");
  assert.equal(await samplePage.locator("h1:visible").count(), 1, "editing the request keeps the plan title as the only H1");
  const sampleNotes = samplePage.getByTestId("input-notes").first();
  await sampleNotes.fill("A fictional request edit kept while reviewing the sample.");
  await sampleNotes.press("Escape");
  assert.equal(await sampleNotes.isVisible(), false);
  assert.equal(await samplePage.getByRole("button", { name: "Edit your request", exact: true }).evaluate((node) => node === document.activeElement), true);
  await samplePage.getByRole("button", { name: "Edit your request", exact: true }).click();
  assert.equal(await sampleNotes.inputValue(), "A fictional request edit kept while reviewing the sample.");
  await samplePage.getByRole("button", { name: "Close your request", exact: true }).click();
  await sampleResults.getByRole("button", { name: "Print student page", exact: true }).press("Enter");
  await samplePage.waitForFunction(() => window.__printTargets.at(-1) === "student");
  await samplePage.emulateMedia({ media: "print" });
  assert.equal(await samplePage.locator(".lesson-print").isVisible(), false);
  assert.equal(await samplePage.locator(".student-print").isVisible(), true);
  const studentText = await samplePage.locator(".student-print").innerText();
  for (const value of [...DEMO_LESSON_PLAN.sentenceFrames, ...DEMO_LESSON_PLAN.keyVocabulary]) assert.ok(studentText.includes(value));
  assert.ok(!studentText.includes(DEMO_LESSON_PLAN.teacherNotes));
  await samplePage.pdf({ path: path.join(screenshots, "student-page.pdf"), format: "A4", printBackground: true });
  await samplePage.emulateMedia({ media: "screen" });
  await samplePage.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await samplePage.waitForFunction(() => document.querySelector(".planner-page").dataset.printTarget === "teacher");
  const whySummary = sampleResults.locator("#plan-rationale > summary");
  await whySummary.press("Enter");
  assert.equal(await sampleResults.locator(".lesson-result-reasons > li").count(), 3);
  const reasonLines = await sampleResults.locator(".lesson-result-reasons > li").allTextContents();
  assert.ok(reasonLines.every((line) => [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(line)].length === 1), "each support reason is one complete sentence");
  await sampleResults.locator("#plan-rationale").evaluate((node) => node.scrollIntoView({ block: "start" }));
  await samplePage.screenshot({ path: path.join(screenshots, "plan-page-reasons-desktop.png") });
  await sampleResults.locator("summary").filter({ hasText: "Full support notes" }).press("Space");
  const sampleReasoning = await sampleResults.getByTestId("planning-diagnosis").innerText();
  for (const [key, value] of Object.entries(DEMO_LESSON_PLAN.instructionalReasoning)) {
    if (key !== "judgmentStatus") assert.ok(sampleReasoning.includes(value), `sample reasoning: ${key}`);
  }
  assert.ok((await sampleResults.getByTestId("first-teaching-move").innerText()).includes(DEMO_LESSON_PLAN.scaffoldSummary));
  assert.ok(!/not recorded/i.test(await sampleResults.innerText()));
  await sampleResults.getByRole("button", { name: "Copy plan", exact: true }).click();
  const sampleCopy = await samplePage.evaluate(() => window.__copied.at(-1));
  assert.ok(sampleCopy.includes(DEMO_LESSON_PLAN.instructionalReasoning.studentOwnedWork));
  await sampleResults.getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await samplePage.getByRole("dialog").getByRole("checkbox", { name: "Include reasoning", exact: true }).check();
  await samplePage.getByRole("dialog").getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await samplePage.emulateMedia({ media: "print" });
  const samplePrint = await samplePage.locator(".lesson-print").innerText();
  assert.ok(!/not recorded/i.test(samplePrint));
  for (const [key, value] of Object.entries(DEMO_LESSON_PLAN.instructionalReasoning)) {
    if (key !== "judgmentStatus" && key !== "fadeWhen") assert.ok(samplePrint.includes(key === "classroomEvidence" ? value.replace(/^[^:]+:\s*/, "") : value), `sample print: ${key}`);
  }
  assert.ok(samplePrint.includes(DEMO_LESSON_PLAN.scaffoldFadingPlan.split("\n")[1].replace(/^\d+\.\s*/, "")), "the fading list retains the readiness condition");
  assert.ok(!samplePrint.includes("Ready for less support"), "no second readiness cue when the fading list covers it");
  await samplePage.emulateMedia({ media: "screen" });
  await sampleResults.getByTestId("planning-diagnosis").scrollIntoViewIfNeeded();
  await samplePage.screenshot({ path: path.join(screenshots, "sample-why-desktop.png") });
  await samplePage.close();
  console.log("PASS: complete fictional sample opens from homepage, with rationale, ownership and adjustment guidance in screen, copy and print");
  await page.goto(`${origin}/planner/`);
  await page.screenshot({ path: path.join(screenshots, "planner-input-desktop.png") });
  const notes = page.getByTestId("input-notes").first();
  await page.evaluate(() => document.fonts.ready);
  await checkBrandContrast(page);
  assert.ok(await page.evaluate(() => Array.from(document.fonts).some((font) => font.family === "Instrument Sans" && font.status === "loaded")), "bundled Instrument Sans is loaded");
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `paste step reflows at ${width}px`);
    await page.screenshot({ path: path.join(screenshots, `planner-input-${width}.png`), fullPage: true });
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `paste step reflows with enlarged text at ${width}px`);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await notes.fill("My unfinished draft: students need help connecting evidence to a claim.");
  await page.getByTestId("input-learner-writing").fill("Can choose a detail but does not yet write the connection.");
  await page.locator("summary").filter({ hasText: "More options" }).click();
  await page.getByTestId("input-source-material").first().fill("Temporary lesson text for my unfinished draft.");
  for (const [status, code, message] of [
    [429, "daily_limit", "Your successful generation allowance resets at midnight UTC."],
    [429, "ip_limit", "This shared network has reached today’s safety limit."],
    [429, "network_rate_limit", "This network is sending too many requests."],
    [503, "capacity", "Scaffold is helping other teachers. Try again in 15 seconds."],
    [503, "global_daily_ceiling", "Scaffold has reached today’s service budget."],
    [503, "global_lifetime_ceiling", "Scaffold’s service budget needs to be renewed. Contact Federico."],
    [503, "provider_capacity", "Scaffold’s AI provider is temporarily at capacity."],
    [503, "provider_credentials", "Scaffold’s AI service needs attention. Contact Federico."],
    [503, "invalid_model_output", "Scaffold received an incomplete response."],
  ]) {
    generationFailure = {status, json:{error:message, code}};
    await page.getByTestId("button-generate").first().click();
    await page.getByText(`${message} Your inputs are still here.`, {exact:true}).first().waitFor();
    assert.match(await notes.inputValue(), /My unfinished draft/);
    assert.match(await page.getByTestId("input-source-material").first().inputValue(), /Temporary lesson text/);
    assert.equal(await page.getByTestId("button-generate").first().isEnabled(), true);
  }
  generationFailure = {status:503, contentType:"text/html", body:"<h1>Service unavailable</h1>"};
  await page.getByTestId("button-generate").first().click();
  await page.getByText("Scaffold’s generation service is temporarily unavailable. Try again in a few minutes. Your inputs are still here.", {exact:true}).first().waitFor();
  assert.match(await notes.inputValue(), /My unfinished draft/);
  generationFailure = null;
  console.log("PASS: planner preserves lesson inputs and displays personal, shared-network, global, and provider failures accurately");
  await page.getByTestId("button-open-recent-plans").click();
  await page.getByRole("dialog").getByRole("button", { name: /Grade 5 writing plan/ }).click();
  assert.match(await page.getByTestId("select-grade-level").first().innerText(), /Grade 5/);
  assert.match(await page.getByTestId("select-language-support-level").first().innerText(), /Targeted language support/);
  assert.equal(await notes.inputValue(), "");
  assert.equal(await page.getByTestId("input-source-material").first().inputValue(), "");
  await page.getByRole("button", { name: "Restore unfinished draft", exact: true }).click();
  assert.match(await notes.inputValue(), /My unfinished draft/);
  assert.match(await page.getByTestId("input-source-material").first().inputValue(), /Temporary lesson text/);
  assert.equal(await page.getByTestId("input-learner-writing").inputValue(), "Can choose a detail but does not yet write the connection.", "task-specific learner descriptions recover with the unfinished draft");

  await page.getByTestId("button-open-recent-plans").click();
  await page.getByRole("dialog").getByRole("button", { name: /Legacy science plan/ }).click();
  const results = page.getByTestId("section-results");
  await results.waitFor({ state: "visible" });
  assert.equal(await results.locator("#plan-overview").evaluate((node) => node.open), true);
  assert.ok((await results.innerText()).includes(legacy.contentObjective), "complete goal appears without truncation");
  assert.ok((await results.innerText()).includes(legacy.languageObjective), "language objective appears outside Edit mode");
  await results.locator("summary").filter({ hasText: "Why this support fits" }).click();
  const legacyReview = results.getByTestId("planning-diagnosis");
  await legacyReview.locator("summary").filter({ hasText: "Full support notes" }).press("Enter");
  assert.ok((await results.innerText()).includes("Before teaching, check this support against what students can do now."));
  assert.ok(!/not recorded/i.test(await results.innerText()));
  assert.equal(await results.getByText("What students still choose", { exact: true }).count(), 0, "missing reasoning rows are hidden");
  await results.getByRole("button", { name: "Copy plan", exact: true }).click();
  const legacyCopy = await page.evaluate(() => window.__copied.at(-1));
  assert.ok(legacyCopy.includes(legacy.contentObjective));
  assert.ok(legacyCopy.includes(legacy.scaffoldPlan));
  assert.ok(!legacyCopy.includes("Likely barrier: \n"), "legacy copy omits an empty barrier line");
  assert.ok(!/not recorded/i.test(legacyCopy));
  await page.emulateMedia({ media: "print" });
  const legacyPrint = await page.locator(".lesson-print").innerText();
  assert.ok(legacyPrint.includes(legacy.contentObjective));
  assert.ok(!/not recorded/i.test(legacyPrint));
  await page.emulateMedia({ media: "screen" });
  assert.ok(!(await page.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library")).find((entry) => entry.id === "legacy-1"))).lesson.instructionalReasoning, "opening an old plan does not add sample reasoning");
  await legacyReview.getByRole("button", { name: "Edit support notes", exact: true }).click();
  const ownership = "Students choose an explanation and the evidence that supports it.";
  await legacyReview.getByRole("textbox", { name: "Edit what students still choose", exact: true }).fill(ownership);
  await legacyReview.getByRole("button", { name: "Done", exact: true }).click();
  assert.ok((await legacyReview.innerText()).includes(ownership), "a hidden optional field can still be edited");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library")).find((entry) => entry.id === "legacy-1").planningDiagnosis.studentOwnedWork), ownership, "legacy edits still save");
  assert.ok((await results.innerText()).includes(legacy.scaffoldFadingPlan.split("\n")[0].replace(/^\d+\.\s*/, "")));

  await page.getByRole("button", { name: "Edit your request", exact: true }).click();
  await page.getByTestId("select-grade-level").first().click();
  await page.getByRole("option", { name: "Grade 5", exact: true }).click();
  await page.getByTestId("select-language-support-level").first().click();
  await page.getByRole("option", { name: /Targeted language support/ }).click();
  await notes.fill("Students locate a detail but do not explain its connection to an interpretation.");
  const generationRequest = page.waitForRequest("**/api/lesson-plan/generate");
  await page.getByTestId("button-generate").first().click();
  await generationRequest;
  await page.getByTestId("generation-progress").waitFor();
  await page.getByTestId("generation-progress").evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: path.join(screenshots, "generating-desktop.png") });
  await page.setViewportSize({ width: 320, height: 1100 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "generating state reflows at 320px");
  await page.screenshot({ path: path.join(screenshots, "generating-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.getByTestId("select-grade-level").first().scrollIntoViewIfNeeded();
  await page.getByTestId("select-grade-level").first().press("Enter");
  await page.getByRole("option", { name: "Grade 1", exact: true }).press("Enter");
  assert.match(await page.getByTestId("select-grade-level").first().innerText(), /Grade 1/);
  await notes.fill("A different unfinished draft entered while generation was pending.");
  await page.getByTestId("input-learner-speaking").fill("A newer fictional observation entered while waiting.");
  await page.getByTestId("button-open-recent-plans").click();
  await page.getByRole("dialog").getByRole("button", { name: /Legacy science plan/ }).click();
  assert.equal(await notes.inputValue(), "");
  releaseGeneration();
  await results.getByRole("heading", { name: generated.title, exact: true }).waitFor();
  assert.equal(submitted.gradeLevel, "Grade 5");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library")));
  assert.equal(stored[0].gradeLevel, "Grade 5");
  assert.equal(stored[0].languageSupportLevel, "4");
  assert.equal(stored[0].lesson.instructionalReasoning.judgmentStatus, "supported");
  assert.ok(!("sourceMaterial" in stored[0]));
  assert.match(await page.getByTestId("select-grade-level").first().innerText(), /Grade 5/);
  assert.equal(await notes.inputValue(), submitted.notes);
  assert.ok((await results.innerText()).includes(generated.scaffoldSummary));
  if (!(await results.getByTestId("planning-diagnosis").isVisible())) {
    await results.locator("summary").filter({ hasText: "Why this support fits" }).click();
  }
  assert.ok((await results.innerText()).includes(generated.instructionalReasoning.studentOwnedWork));
  await page.emulateMedia({ media: "print" });
  assert.ok(await page.getByText(generated.languageObjective, { exact: true }).first().isVisible());
  assert.ok(await page.getByText(generated.instructionalReasoning.studentOwnedWork, { exact: false }).first().isVisible());
  await page.emulateMedia({ media: "screen" });
  await mkdir(screenshots, { recursive: true });
  await results.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(screenshots, "planner-desktop.png") });
  await page.setViewportSize({ width: 390, height: 1100 });
  await results.evaluate((element) => element.scrollIntoView({ block: "start" }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "mobile has no horizontal overflow");
  await page.screenshot({ path: path.join(screenshots, "planner-mobile.png") });
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "enlarged text has no horizontal overflow");
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.getByRole("button", { name: "Restore unfinished draft", exact: true }).click();
  assert.match(await notes.inputValue(), /different unfinished draft/);
  assert.equal(await page.getByTestId("input-learner-speaking").inputValue(), "A newer fictional observation entered while waiting.", "learner observations entered during generation stay recoverable");
  assert.match(await page.getByTestId("select-grade-level").first().innerText(), /Grade 1/);

  const share = `u.${Buffer.from(JSON.stringify({ version: 1, plan: { lesson: legacy, gradeLevel: "Grade 4", languageSupportLevel: "1", topic: "Reading evidence" } })).toString("base64url")}`;
  await page.goto(`${origin}/planner?share=${share}#plan-supports`);
  await page.getByTestId("section-results").getByRole("heading", { name: legacy.title, exact: true }).waitFor();
  assert.ok(page.url().includes(`share=${share}`), "directory redirect preserves shared-plan query");
  assert.match(await page.getByTestId("select-grade-level").first().innerText(), /Grade 4/);
  await page.reload();
  await page.getByTestId("section-results").getByRole("heading", { name: legacy.title, exact: true }).waitFor();
  assert.ok(!/not recorded/i.test(await page.getByTestId("section-results").innerText()));

  const accountShare = `u.${Buffer.from(JSON.stringify({ version: 1, plan: { lesson: generated, gradeLevel: "Grade 5", languageSupportLevel: "4", topic: "Reading explanations", unitProfile: null } })).toString("base64url")}`;
  await page.goto(`${origin}/planner/?share=${accountShare}`);
  await page.getByTestId("section-results").getByRole("heading", { name: generated.title, exact: true }).waitFor();
  assert.ok((await page.getByTestId("section-results").innerText()).includes(generated.languageObjective), "account snapshots with an empty unit profile remain shareable");
  await page.reload();
  await page.getByTestId("section-results").getByRole("heading", { name: generated.title, exact: true }).waitFor();

  await page.goto(`${origin}/classroom-copilot/`);
  const need = page.getByTestId("input-need").first();
  await need.fill("Students can choose a reading detail but need help explaining its connection to an inference.");
  generationFailure = {status:503, json:{error:"Scaffold’s AI provider is temporarily at capacity.", code:"provider_capacity"}};
  await page.getByTestId("button-generate").first().click();
  await page.getByText("Scaffold’s AI provider is temporarily at capacity. Your inputs are still here.", {exact:true}).first().waitFor();
  assert.match(await need.inputValue(), /choose a reading detail/);
  generationFailure = null;
  console.log("PASS: Copilot preserves its classroom evidence and uses the same actionable error messages");

  requireAccessCode = true;
  await page.goto(`${origin}/about/`);
  await page.getByRole("heading", { name: "About, methodology, and terms" }).waitFor();
  assert.equal(await page.title(), "About and Methodology | Scaffold");
  await page.getByRole("link", { name: "Back to Scaffold" }).first().click();
  await page.getByRole("heading", { name: "Your plan includes" }).waitFor();
  assert.equal(await page.title(), "Scaffold | Lesson support for multilingual learners");
  assert.ok(!(await page.locator("body").innerText()).includes("concept only"));
  await page.setViewportSize({ width: 390, height: 1100 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.screenshot({ path: path.join(screenshots, "homepage-mobile.png"), fullPage: true });
  assert.deepEqual(errors, [], "no runtime page errors");
  await runAccessibilityChecks(browser, { origin, output: screenshots, sample: DEMO_LESSON_PLAN });
  await runLessonXrayChecks(browser, { origin, sample: DEMO_LESSON_PLAN });
  await runCheckInChecks(browser, { origin, sample: DEMO_LESSON_PLAN });
  await runPrivacyChecks(browser, { origin, sample: DEMO_LESSON_PLAN });
  await runGradeRangeChecks(browser, { origin, sample: DEMO_LESSON_PLAN });
  console.log("Passed: public route status/metadata, saved-plan settings, draft recovery, complete objectives, request snapshots, evidence guidance, print, mobile, enlarged text, legacy shared links, public About, and homepage promises. No live API calls.");
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: path.join(screenshots, "failure.png"), fullPage: true });
  }
  throw error;
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
