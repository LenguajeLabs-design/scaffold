// Share-window and shared-link regression. All plans are fictional; no network calls.
import assert from "node:assert/strict";
import { mkdir, readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import axe from "axe-core";
import { createFakeShareApi } from "./fake-share-api.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "artifacts/speak-your-lesson/dist/public");
const output = path.join(root, "test-results/sharing");
await mkdir(output, { recursive: true });
const types = { ".css": "text/css", ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  let file = path.join(publicDir, decodeURIComponent(url.pathname));
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const OBSERVATION = "FICTIONAL-OBSERVATION students retell but do not explain.";
const BARRIER = "FICTIONAL-BARRIER linking a detail to an idea.";
const NOTE = "FICTIONAL-NOTE seat the quiet table near the chart.";
const reasoning = {
  judgmentStatus: "supported", classroomEvidence: OBSERVATION, likelyBarrier: BARRIER,
  evidenceToGather: "Listen for because.", studentOwnedWork: "Students choose the detail.",
  fadeWhen: "Students link ideas alone.", changeOrIncreaseWhen: "Students only retell.",
};
const plan = {
  lesson: {
    title: "Explain what a character's actions show", integratedUnitGoal: "Explain a character.",
    contentObjective: "Explain how actions show character.", languageObjective: "Use because to link ideas.",
    languageFunctionObjective: "Explain", languageFeatureObjective: "because",
    keyVocabulary: ["evidence", "reveal"], sentenceFrames: ["The character ___, which shows ___."],
    warmUp: "Act out one action.", mainActivity: "Pairs explain one action.", speakingActivity: "Share with a partner.",
    exitTicket: "Write one sentence.", teacherNotes: `Materials:\n• Chart paper\n• Short story\n\n${NOTE}`,
    scaffoldPlan: "Model one sentence.", scaffoldFadingPlan: "Remove the frame.", formativeAssessment: "Listen for because.",
    sourcesUsed: [], instructionalReasoning: reasoning,
  },
  gradeLevel: "Grade 4", languageSupportLevel: "3", topic: "Character actions",
  planSettings: { checkIn: { choice: "hold", date: "2026-12-01" } },
};
const secrets = [OBSERVATION, BARRIER, NOTE];
const api = createFakeShareApi();
const browser = await chromium.launch({ headless: true });

async function open(options = {}, phoneMenu = false) {
  const context = await browser.newContext({ reducedMotion: "reduce", ...options });
  await context.addInitScript(({ phoneMenu }) => {
    window.__copied = [];
    window.__sent = [];
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => window.__copied.push(text) } });
    Object.defineProperty(navigator, "share", { value: phoneMenu ? async (data) => window.__sent.push(data) : undefined });
  }, { phoneMenu });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (await api.handle(route, url)) return;
    if (url.pathname.startsWith("/api/access/config")) return route.fulfill({ json: { requireAccessCode: false, dailyLimit: 5 } });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    if (url.origin !== origin) return route.abort();
    return route.continue();
  });
  return { context, page: await context.newPage() };
}
const planFor = (url) => api.shares.get(new URL(url).searchParams.get("s"))?.plan;
const audit = async (page, name) => {
  // Colors read halfway through the window's fade-in aren't what a teacher sees.
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running"));
  await page.evaluate(axe.source);
  const result = await page.evaluate(() => window.axe.run());
  assert.deepEqual(result.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target + " " + n.any[0]?.message).join("; ")}`), [], `${name} accessibility`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} fits its width`);
};

try {
  // A posted link must preview without naming the plan or dropping its code.
  const html = await readFile(path.join(publicDir, "shared/index.html"), "utf8");
  assert.match(html, /og:title" content="A lesson plan shared with you/);
  assert.match(html, /og:image" content="https:\/\/scaffolded\.app\//);
  assert.match(html, /name="robots" content="noindex/);
  assert.ok(!/og:url|rel="canonical"/.test(html), "no canonical address to replace the shared one");
  assert.ok(!(await readFile(path.join(publicDir, "sitemap.xml"), "utf8")).includes("shared"));

  const old = `u.${Buffer.from(JSON.stringify({ version: 1, plan })).toString("base64url")}`;

  // Computer: a first-time visitor sees the plan, then shares it onward.
  const desktop = await open({ viewport: { width: 1280, height: 900 } });
  const page = desktop.page;
  await page.goto(`${origin}/planner/?share=${old}`);
  await page.getByRole("heading", { name: plan.lesson.title, exact: true }).waitFor();
  assert.equal(await page.getByRole("dialog").count(), 0, "no walkthrough covers a shared plan");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Share link", exact: true });
  const privateUrl = await box.inputValue();
  assert.equal(new URL(privateUrl).pathname, "/shared/");
  const stored = planFor(privateUrl);
  for (const secret of secrets) assert.ok(!JSON.stringify(stored).includes(secret), `left out by default: ${secret}`);
  assert.equal(stored.planSettings.checkIn, undefined);
  assert.equal(stored.lesson.teacherNotes, "Materials:\n• Chart paper\n• Short story", "materials stay");
  assert.equal(stored.planningDiagnosis.fadeWhen, reasoning.fadeWhen, "teaching guidance stays");
  const social = Object.fromEntries(await page.getByRole("list", { name: "Post or send it" }).getByRole("link").evaluateAll((links) => links.map((a) => [a.dataset.site, a.href])));
  assert.deepEqual(Object.keys(social), ["Facebook", "LinkedIn", "X", "WhatsApp", "Email"]);
  for (const [name, href] of Object.entries(social)) {
    assert.ok(decodeURIComponent(href).includes(privateUrl), `${name} carries the link`);
    assert.ok(!decodeURIComponent(href).includes(plan.lesson.title), `${name} does not name the plan`);
  }
  await audit(page, "share window");
  await page.screenshot({ path: path.join(output, "share-computer.png") });

  // Adding notes replaces an unused link and hides public posting.
  const notes = page.getByRole("checkbox", { name: "Include my class notes" });
  await notes.click();
  await page.getByText(/This link shows your classroom observations/).waitFor();
  const notesUrl = await box.inputValue();
  assert.equal(planFor(privateUrl), undefined, "the unused link is turned off");
  for (const secret of secrets) assert.ok(JSON.stringify(planFor(notesUrl)).includes(secret), `included on request: ${secret}`);
  assert.equal(await page.getByRole("link", { name: /LinkedIn/ }).count(), 0, "class notes are not offered for posting");
  await page.getByRole("button", { name: "Copy link", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.__copied), [notesUrl]);
  await notes.click();
  await page.getByRole("link", { name: /LinkedIn/ }).waitFor();
  const cleanUrl = await box.inputValue();
  assert.ok(planFor(notesUrl), "a copied link keeps working");
  await desktop.context.close();

  // Phone: opens on the plan and uses the phone's own share menu.
  const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true);
  await phone.page.goto(cleanUrl);
  await phone.page.getByText("Another teacher shared this plan with you").waitFor();
  await phone.page.getByRole("heading", { name: plan.lesson.title, exact: true }).waitFor();
  assert.equal(await phone.page.getByRole("dialog").count(), 0);
  assert.ok(!(await phone.page.locator("main").first().innerText()).includes("FICTIONAL-"));
  await phone.page.waitForTimeout(400);
  await audit(phone.page, "shared plan");
  await phone.page.screenshot({ path: path.join(output, "opened-phone.png") });
  // A plan that still holds class notes shows the private-by-default choice.
  await phone.page.goto(`${origin}/planner/?share=${old}`);
  await phone.page.getByRole("button", { name: "Share", exact: true }).click();
  await phone.page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
  await phone.page.getByRole("checkbox", { name: "Include my class notes" }).waitFor();
  await phone.page.getByRole("button", { name: "Send or post" }).waitFor();
  await audit(phone.page, "phone share window");
  assert.ok(await phone.page.getByRole("dialog").evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth), "the phone share window doesn't scroll sideways");
  await phone.page.screenshot({ path: path.join(output, "share-phone.png") });
  const phoneUrl = await phone.page.getByRole("textbox", { name: "Share link", exact: true }).inputValue();
  await phone.page.getByRole("button", { name: "Send or post" }).click();
  const [sent] = await phone.page.evaluate(() => window.__sent);
  assert.equal(sent.url, phoneUrl);
  assert.ok(!JSON.stringify(sent).includes(plan.lesson.title));
  await phone.page.keyboard.press("Escape");

  // Starting their own keeps the page open and leaves the shared address.
  await phone.page.getByRole("button", { name: "Make one for my class" }).click();
  await phone.page.getByRole("heading", { name: "Plan a lesson" }).waitFor();
  assert.equal(new URL(phone.page.url()).pathname + new URL(phone.page.url()).search, "/planner/");
  assert.equal(await phone.page.getByTestId("input-notes").first().inputValue(), "");
  await phone.page.goto(cleanUrl);
  await phone.page.getByRole("button", { name: "Save my copy" }).click();
  await phone.page.getByTestId("request-summary").waitFor();
  assert.equal(new URL(phone.page.url()).pathname, "/planner/");
  assert.ok(await phone.page.getByRole("heading", { name: plan.lesson.title, exact: true }).isVisible(), "the saved copy stays open");

  // It doesn't cover the terms or privacy policy either, and isn't used up there.
  await phone.page.goto(`${origin}/about/#privacy`);
  await phone.page.getByRole("heading", { name: "Privacy policy", exact: true }).waitFor();
  await phone.page.waitForTimeout(300);
  assert.equal(await phone.page.getByRole("dialog").count(), 0, "no walkthrough covers the privacy policy");
  await phone.page.getByRole("button", { name: /First time here/ }).click();
  await phone.page.getByRole("dialog").getByText("Welcome to Scaffold").waitFor();
  await phone.page.evaluate(() => localStorage.removeItem("scaffold-onboarding-seen-v1"));

  // The walkthrough still greets someone who later visits on their own.
  await phone.page.goto(`${origin}/planner/`);
  await phone.page.getByRole("dialog").getByText("Welcome to Scaffold").waitFor();

  await phone.page.goto(`${origin}/shared/?s=${"x".repeat(22)}`);
  await phone.page.getByText(/link was turned off, has expired/).waitFor();
  await phone.context.close();
  console.log("PASS: plan-first shared links, private-by-default class notes, phone share menu, social links, previews, own-plan start and accessibility");
} finally {
  await browser.close();
  server.close();
}
