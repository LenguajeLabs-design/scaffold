// Mocked browser regression: repository-template data only, no live generation.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import axe from "axe-core";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "artifacts/speak-your-lesson/dist/public");
const output = path.join(root, "test-results/pathways");
await mkdir(output, { recursive: true });
assert.ok(
  await stat(path.join(publicDir, "pathway-preview/index.html")).catch(
    () => null,
  ),
  "Build with VITE_PATHWAY_PREVIEW=true before this test",
);
assert.ok(
  !(await readFile(path.join(publicDir, "sitemap.xml"), "utf8")).includes(
    "pathway-preview",
  ),
);
const sample = JSON.parse(
  await readFile(
    path.join(root, "artifacts/api-server/fixtures/pathway-template.json"),
    "utf8",
  ),
);
const generatedPathway = {
  ...sample,
  id: crypto.randomUUID(),
  title: "The Rock Cycle",
  gradeLevel: "Grade 4",
  weeks: 4,
  stages: sample.stages.map((stage, i) => ({
    ...stage,
    weeks: [Math.min(i + 1, 4)],
  })),
  topics: sample.topics.map((topic) => ({
    ...topic,
    weeks: [...new Set(topic.weeks.map((w) => Math.min(w, 4)))],
  })),
  generation: {
    kind: "ai-draft",
    provisional: true,
    parts: [
      "overview",
      "finalTask",
      "sustainedObjective",
      "genre",
      "functions",
      "field",
      "explore",
      "joint",
      "independent",
      "reflect",
      "wordBank",
      "topics",
      "routines",
    ].map((part) => ({
      part,
      source: part === "finalTask" ? "curriculum" : "suggestion",
    })),
    evidenceToGather: "Ask for a short original explanation of a change.",
    studentOwnedWork: "Students choose and explain the connections.",
    fadeWhen:
      "Reduce the frame after independent explanations connect a cause to a change.",
    changeOrIncreaseWhen:
      "Add partner rehearsal if explanations only name the stages.",
  },
};
const account = {
  id: "fictional-account",
  email: "teacher@example.com",
  marketingOptIn: false,
};
let failDraft = false;
let remainingAllowance = 6;
let remote = [],
  failSave = false,
  failDelete = false,
  holdSave = null,
  releaseSave;
const requests = [],
  contexts = [],
  errors = [];
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".mjs": "text/javascript",
};
// Fictional Grade 4 rock cycle unit (cyclical explanation). Never a real plan.
const rockUnit = [
  "Grade 4 Science: The Rock Cycle",
  "Students explain how rocks change from one type to another over time.",
  "Final task: draw and explain the rock cycle using the words weathering, erosion, melting and cooling.",
  "Student Mira will lead the opening discussion.",
].join("\n");
const external = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let file = path.resolve(publicDir, "." + decodeURIComponent(url.pathname));
  if (file !== publicDir && !file.startsWith(publicDir + path.sep)) {
    res.writeHead(404).end();
    return;
  }
  if ((await stat(file).catch(() => null))?.isDirectory())
    file = path.join(file, "index.html");
  const data = await readFile(file).catch(() => null);
  res.writeHead(data ? 200 : 404, {
    "Content-Type": mime[path.extname(file)] ?? "application/octet-stream",
  });
  res.end(data ?? "Not found");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser, primaryPage;
async function contextFor(seed = []) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  contexts.push(context);
  await context.addInitScript(
    ({ seed }) => {
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      if (!localStorage.getItem("scaffold-pathway-library"))
        localStorage.setItem("scaffold-pathway-library", JSON.stringify(seed));
      window.google = {
        accounts: {
          id: {
            initialize(options) {
              window.__googleOptions = options;
            },
            renderButton(element, options) {
              const b = document.createElement("button");
              b.textContent = "Continue with Google";
              b.onclick = () =>
                window.__googleOptions.callback({
                  credential: `fictional.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.test`,
                  state: options.state,
                });
              element.appendChild(b);
            },
          },
        },
      };
    },
    { seed },
  );
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (!url.pathname.startsWith("/api/"))
      return url.origin === origin
        ? route.continue()
        : (external.push(url.host), route.abort());
    const body = req.postDataJSON();
    requests.push({ path: url.pathname, method: req.method(), body });
    if (url.pathname === "/api/access/config")
      return route.fulfill({
        json: {
          requireAccessCode: false,
          googleClientId: "fictional.apps.googleusercontent.com",
        },
      });
    if (url.pathname === "/api/account/units" && req.method() === "GET")
      return route.fulfill({ json: { account, units: remote } });
    if (url.pathname === "/api/account/units" && req.method() === "POST") {
      if (holdSave) {
        const pending = holdSave;
        holdSave = null;
        await pending;
      }
      if (failSave)
        return route.fulfill({
          status: 503,
          json: { error: "Account unavailable. Try again." },
        });
      const unit = {
        id: body.pathway.id,
        title: body.pathway.title,
        gradeLevel: body.pathway.gradeLevel,
        savedAt: new Date().toISOString(),
        pathway: body.pathway,
      };
      remote = [unit, ...remote.filter((u) => u.id !== unit.id)];
      return route.fulfill({ json: { account, unit } });
    }
    if (
      url.pathname.startsWith("/api/account/units/") &&
      req.method() === "DELETE"
    ) {
      if (failDelete)
        return route.fulfill({ status: 503, json: { error: "Try again." } });
      remote = remote.filter((u) => u.id !== url.pathname.split("/").at(-1));
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/api/account/lessons") {
      if (req.method() === "DELETE") {
        remote = [];
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { account, lessons: [] } });
    }
    if (url.pathname === "/api/events") return route.fulfill({ status: 204 });
    if (url.pathname === "/api/pathway/allowance")
      return route.fulfill({
        json: {
          remaining: remainingAllowance,
          dailyLimit: 6,
          cooldownSeconds: 0,
          resetsAt: "2026-12-29T00:00:00Z",
          enabled: true,
        },
      });
    if (url.pathname === "/api/pathway/questions")
      return route.fulfill({
        json: {
          draftSession: "0".repeat(115),
          maxDraftAttempts: 3,
          reading:
            "A four-week unit on how rocks change, ending with a labeled rock cycle diagram and explanation.",
          questions: [
            {
              id: "q1",
              question: "Which language matters most for the final task?",
              fromCurriculum: "draw and explain the rock cycle",
              why: "It decides whether frames focus on sequence or on cause.",
              options: [
                { label: "Sequencing each change in order" },
                { label: "Explaining what causes each change" },
              ],
            },
            {
              id: "q2",
              question: "Where is your class starting from?",
              why: "It sets how much support the first frames give.",
              options: [
                { label: "Most are new to science words in English" },
                { label: "Most can describe rocks but not explain change" },
              ],
            },
            {
              id: "q3",
              question: "Should the unit change topic partway through?",
              why: "Topics add their own words.",
              options: [
                { label: "No, one topic" },
                { label: "Yes, volcanoes then fossils" },
              ],
            },
          ],
        },
      });
    if (url.pathname === "/api/pathway/draft") {
      if (failDraft)
        return route.fulfill({
          status: 503,
          json: {
            error:
              "The provider is temporarily unavailable. This failed generation does not use your personal allowance.",
            code: "provider_capacity",
          },
        });
      return route.fulfill({
        json: {
          pathway: generatedPathway,
          notes: [
            {
              part: "finalTask",
              source: "curriculum",
              why: "From your final task: draw and explain the rock cycle.",
            },
            {
              part: "field",
              source: "suggestion",
              why: "Starting with rock samples builds the words before any writing.",
            },
            {
              part: "routines",
              source: "suggestion",
              why: "You said most students are new to science words in English.",
            },
          ],
        },
      });
    }
    errors.push("Unexpected API request: " + url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
async function signIn(page) {
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
}
async function audit(page, label) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () =>
    (await window.axe.run(document)).violations.filter(
      (v) =>
        ["serious", "critical"].includes(v.impact) || v.id === "heading-order",
    ),
  );
  assert.deepEqual(
    violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    [],
    label,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    label + " has no horizontal scroll",
  );
}
const stored = (page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("scaffold-pathway-library")),
  );
async function openSaved(page, title = sample.title) {
  if (!(await page.locator(".pathway-library").evaluate((el) => el.open)))
    await page.locator(".pathway-library summary").click();
  await page
    .locator(".pathway-library")
    .getByRole("button", { name: new RegExp(title) })
    .click();
}
const save = (page) =>
  page
    .getByRole("button", { name: "Save pathway", exact: true })
    .first()
    .click();
try {
  browser = await chromium.launch({ headless: true });
  const page = (primaryPage = await contextFor());
  await page.goto(origin + "/pathway-preview/");
  assert.equal(
    await page.locator('meta[name="robots"]').getAttribute("content"),
    "noindex, follow",
  );
  assert.equal(
    await page
      .locator("nav")
      .getByRole("link", { name: /pathway|unit/i })
      .count(),
    0,
  );
  await audit(page, "curriculum step 1");
  // Start from the teacher's curriculum: read on the device, reviewed, then drafted.
  const draftPage = await contextFor();
  await draftPage.goto(origin + "/pathway-preview/");
  const fixtures = await browser.newPage();
  await fixtures.setContent(
    `<main style="font:28px sans-serif;padding:40px;max-width:900px">${rockUnit
      .split("\n")
      .map((line) => `<p>${line}</p>`)
      .join("")}</main>`,
  );
  const pdfBytes = await fixtures.pdf({ format: "A4" });
  const photo = await fixtures.screenshot({ fullPage: true });
  await draftPage
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "rock-cycle.pdf",
      mimeType: "application/pdf",
      buffer: pdfBytes,
    });
  const curriculum = draftPage.getByLabel("Or paste your curriculum here");
  await draftPage.waitForFunction(() =>
    document.querySelector(".pathway-curriculum")?.value.includes("weathering"),
  );
  // A mixed PDF must not silently omit its scanned page.
  await fixtures.setContent(
    `<main style="font:20px sans-serif"><p>A fictional unit cover with enough readable text to trigger the old whole-document text shortcut.</p><div style="break-before:page"><img style="width:550px" src="data:image/png;base64,${photo.toString("base64")}"></div></main>`,
  );
  const mixedBytes = await fixtures.pdf({ format: "A4" });
  await fixtures.close();
  await curriculum.fill("");
  await draftPage
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "mixed.pdf",
      mimeType: "application/pdf",
      buffer: mixedBytes,
    });
  await draftPage.waitForFunction(
    () =>
      /PDF page 2[\s\S]*weathering/i.test(
        document.querySelector(".pathway-curriculum")?.value ?? "",
      ),
    null,
    { timeout: 120000 },
  );
  await draftPage
    .getByText(/PDF page 2 was read as an image in English/)
    .waitFor();
  await draftPage
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "additional.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Fictional added unit notes."),
    });
  await draftPage.waitForFunction(() =>
    document
      .querySelector(".pathway-curriculum")
      ?.value.includes("Fictional added unit notes."),
  );
  await draftPage
    .getByText(/PDF page 2 was read as an image in English/)
    .waitFor();
  await curriculum.fill("");
  assert.equal(
    await draftPage
      .getByText(/PDF page 2 was read as an image in English/)
      .count(),
    0,
    "clearing the unit also clears its extraction warnings",
  );
  await draftPage
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "rock-cycle.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(rockUnit),
    });
  await draftPage.waitForFunction(() =>
    document.querySelector(".pathway-curriculum")?.value.includes("weathering"),
  );
  await curriculum.fill("");
  const { zipSync, strToU8 } = createRequire(
    path.join(root, "artifacts/speak-your-lesson/package.json"),
  )("fflate");
  const w =
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const docx = zipSync({
    "word/document.xml": strToU8(
      `<?xml version="1.0"?><w:document ${w}><w:body>${rockUnit
        .split("\n")
        .map((line) => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`)
        .join(
          "",
        )}<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Week 1</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`,
    ),
  });
  await draftPage
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: "rock-cycle.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer: Buffer.from(docx),
    });
  await draftPage.waitForFunction(() =>
    /weathering[\s\S]*Week 1/.test(
      document.querySelector(".pathway-curriculum")?.value ?? "",
    ),
  );
  await curriculum.fill("");
  // Photos are read on this device by Scaffold's own copy of the reader.
  await draftPage
    .locator('input[type="file"][capture]')
    .setInputFiles({ name: "page.png", mimeType: "image/png", buffer: photo });
  await draftPage.waitForFunction(
    () =>
      /rock cycle/i.test(
        document.querySelector(".pathway-curriculum")?.value ?? "",
      ),
    null,
    { timeout: 120_000 },
  );
  // Google sign-in and fonts load on every page; nothing else may be contacted.
  assert.deepEqual(
    external.filter((host) => !/(^|\.)google(apis)?\.com$/.test(host)),
    [],
    "file and photo reading contact no other site",
  );
  await curriculum.fill(rockUnit);
  await draftPage.getByLabel("Grade", { exact: true }).selectOption("Grade 4");
  await draftPage.getByLabel("Number of weeks").fill("4");
  await draftPage
    .getByLabel("Your class's language (optional)")
    .fill("Most students are new to English science words.");
  await draftPage
    .getByRole("button", { name: "Next: check what Scaffold read" })
    .click();
  await draftPage
    .getByRole("button", { name: "Remove Mira from Curriculum text" })
    .click();
  assert.equal(
    await draftPage
      .getByRole("button", { name: "Next: Scaffold's questions" })
      .isDisabled(),
    true,
    "reading the curriculum needs sign-in",
  );
  await audit(draftPage, "curriculum check");
  await draftPage.setViewportSize({ width: 390, height: 844 });
  await draftPage.screenshot({
    path: path.join(output, "curriculum-check-phone.png"),
    fullPage: true,
  });
  await draftPage.setViewportSize({ width: 1440, height: 1000 });
  await draftPage
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await draftPage
    .getByRole("button", { name: "Next: Scaffold's questions" })
    .click();
  await draftPage
    .getByRole("heading", { name: "A few questions for you" })
    .waitFor();
  const asked = requests.find((r) => r.path === "/api/pathway/questions").body;
  assert.equal(asked.weeks, 4);
  assert.ok(
    !asked.curriculumText.includes("Mira"),
    "the removed name is not sent",
  );
  assert.deepEqual(
    Object.keys(asked).sort(),
    ["classProfile", "curriculumText", "gradeLevel", "weeks"],
    "only reviewed text and setup are sent, never a file",
  );
  assert.match(
    await draftPage.locator(".pathway-quote").first().textContent(),
    /draw and explain/,
  );
  await audit(draftPage, "curriculum questions");
  await draftPage.setViewportSize({ width: 390, height: 844 });
  await audit(draftPage, "curriculum questions on a phone");
  await draftPage.screenshot({
    path: path.join(output, "curriculum-questions-phone.png"),
    fullPage: true,
  });
  await draftPage.setViewportSize({ width: 1440, height: 1000 });
  await draftPage.getByLabel("Explaining what causes each change").check();
  await draftPage
    .getByRole("group", { name: /Where is your class/ })
    .getByLabel("My own answer")
    .check();
  await draftPage
    .getByLabel("Your answer to question 2")
    .fill("About half can name rock types.");
  remainingAllowance = 1;
  await draftPage.getByRole("button", { name: "Refresh allowance" }).click();
  await draftPage.getByText(/1 successful generations left today/).waitFor();
  await draftPage.getByRole("button", { name: "Back to the text" }).click();
  await draftPage
    .getByRole("button", { name: "Next: Scaffold's questions" })
    .click();
  assert.equal(
    requests.filter((r) => r.path === "/api/pathway/questions").length,
    1,
    "reviewing unchanged text reuses paid questions even with one allowance left",
  );
  assert.equal(
    await draftPage.getByLabel("Your answer to question 2").inputValue(),
    "About half can name rock types.",
  );
  const programmaticDialog = draftPage.waitForEvent("dialog");
  const routeChange = draftPage.evaluate(() =>
    window.history.pushState(null, "", "/planner/"),
  );
  await (await programmaticDialog).dismiss();
  await routeChange;
  assert.match(new URL(draftPage.url()).pathname, /pathway-preview/);
  await draftPage
    .getByLabel("Your answer to question 2")
    .fill("Student Mira can name rock types.");
  await draftPage
    .getByRole("button", { name: "Remove Mira from Answer to question 2" })
    .click();
  await draftPage
    .getByLabel("Your answer to question 2")
    .fill("About half can name rock types.");
  const leave = draftPage.waitForEvent("dialog");
  const clickLeave = draftPage
    .getByRole("link", { name: "Lesson planner", exact: true })
    .click();
  await (await leave).dismiss();
  await clickLeave;
  assert.match(new URL(draftPage.url()).pathname, /pathway-preview/);
  const beforeReload = draftPage.waitForEvent("dialog");
  const reload = draftPage.reload().catch(() => null);
  const reloadWarning = await beforeReload;
  assert.equal(reloadWarning.type(), "beforeunload");
  await reloadWarning.dismiss();
  await reload;
  assert.equal(
    await draftPage.getByLabel("Your answer to question 2").inputValue(),
    "About half can name rock types.",
  );
  failDraft = true;
  await draftPage.getByRole("button", { name: "Draft my pathway" }).click();
  await draftPage
    .getByRole("alert")
    .filter({ hasText: "Your answers are still here" })
    .waitFor();
  assert.equal(
    await draftPage.getByLabel("Your answer to question 2").inputValue(),
    "About half can name rock types.",
  );
  assert.equal(
    requests.filter((r) => r.path === "/api/pathway/questions").length,
    1,
  );
  failDraft = false;
  await draftPage.getByRole("button", { name: "Try drafting again" }).click();
  await draftPage
    .getByText("Draft from Scaffold. Change anything before you save.")
    .waitFor();
  const drafted = requests.find((r) => r.path === "/api/pathway/draft").body;
  assert.deepEqual(drafted.answers, [
    {
      question: "Which language matters most for the final task?",
      answer: "Explaining what causes each change",
    },
    {
      question: "Where is your class starting from?",
      answer: "About half can name rock types.",
    },
  ]);
  assert.match(
    await draftPage.locator(".pathway-source-curriculum").first().textContent(),
    /From your curriculum/,
  );
  assert.match(
    await draftPage.locator(".pathway-source-suggestion").first().textContent(),
    /Scaffold's suggestion/,
  );
  assert.equal(
    (await stored(draftPage)).length,
    0,
    "a draft is not saved until the teacher saves",
  );
  await audit(draftPage, "curriculum draft");
  await draftPage.setViewportSize({ width: 390, height: 844 });
  await draftPage.screenshot({
    path: path.join(output, "curriculum-draft-phone.png"),
  });
  await draftPage.setViewportSize({ width: 1440, height: 1000 });
  // Long text is counted, never silently cut off.
  const finalTask = draftPage.getByLabel("Final task", { exact: true });
  await finalTask.fill("x".repeat(520));
  assert.equal((await finalTask.inputValue()).length, 520);
  assert.match(
    await draftPage.locator(".pathway-counter-over").first().textContent(),
    /20 over/,
  );
  await save(draftPage);
  assert.match(
    await draftPage.getByRole("alert").textContent(),
    /Final task is 20 characters too long/,
  );
  await finalTask.fill("Draw and explain the rock cycle.");
  await save(draftPage);
  await draftPage
    .getByText("Saved in this browser and to your account.")
    .waitFor();
  const savedDraft = JSON.stringify(await stored(draftPage));
  assert.ok(
    !savedDraft.includes("weathering, erosion") &&
      !savedDraft.includes("rock types"),
    "curriculum text and answers are not saved",
  );
  await draftPage.reload();
  await draftPage.getByRole("button", { name: /The Rock Cycle/ }).click();
  await draftPage
    .getByText("Draft from Scaffold. Change anything before you save.")
    .waitFor();
  assert.match(
    await draftPage.locator(".pathway-note").innerText(),
    /AI-assisted/,
  );
  await draftPage.emulateMedia({ media: "print" });
  assert.match(
    await draftPage.locator(".pathway-print").innerText(),
    /AI-assisted draft/,
  );
  assert.ok(
    !(await draftPage.locator(".pathway-print").innerText()).includes(
      "About half can name rock types",
    ),
  );
  await draftPage.emulateMedia({ media: "screen" });
  remote = [];
  await page.getByRole("button", { name: "Fill it in myself instead" }).click();
  await audit(page, "setup");
  await page
    .getByLabel("Unit title", { exact: true })
    .fill("Fictional practice unit");
  await page
    .getByLabel("What will students learn?", { exact: true })
    .fill("Discuss reasons and evidence. Student Mira needs a frame.");
  await page
    .getByLabel("Final task", { exact: true })
    .fill("Present an argument.");
  await page.getByRole("button", { name: "Build my pathway" }).press("Enter");
  assert.equal((await stored(page)).length, 0, "setup does not save");
  await page
    .getByRole("button", { name: "Remove Mira from Unit summary" })
    .click();
  await page
    .getByLabel("Kind of text", { exact: true })
    .selectOption("one position");
  await page.getByRole("checkbox", { name: "argue", exact: true }).check();
  await page
    .getByRole("button", { name: "Add core word", exact: true })
    .click();
  await page.getByLabel("Core word 1", { exact: true }).fill("claim");
  await page
    .getByLabel("Introduce word 1 at", { exact: true })
    .selectOption("explore");
  await page.getByRole("button", { name: "Add topic", exact: true }).click();
  await page
    .getByLabel("Topic 1 title", { exact: true })
    .fill("Fictional practice topic");
  await page
    .getByLabel("Topic 1 words (one per line, up to 8)", { exact: true })
    .fill("reason\nevidence");
  await page
    .getByRole("group", { name: "Topic 1 weeks", exact: true })
    .getByRole("checkbox", { name: "3", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Add third routine", exact: true })
    .click();
  await page
    .getByLabel("Why routine 3 helps", { exact: true })
    .fill("Connect ideas using because, but and so.");
  await page
    .getByLabel("Build the field · language focus", { exact: true })
    .fill("State a position.");
  await save(page);
  await page
    .getByRole("status")
    .filter({ hasText: "Saved in this browser" })
    .waitFor();
  assert.ok(!(await stored(page))[0].pathway.overview.includes("Mira"));
  const savedInput = (await stored(page))[0].pathway;
  assert.equal(savedInput.genre.subtype, "one position");
  assert.deepEqual(savedInput.wordBank, [
    { word: "claim", introducedAt: "explore" },
  ]);
  assert.deepEqual(savedInput.topics[0], {
    title: "Fictional practice topic",
    weeks: [3],
    words: ["reason", "evidence"],
  });
  assert.equal(savedInput.routines.length, 3);
  await page.reload();
  await openSaved(page, "Fictional practice unit");
  assert.equal(
    await page.getByLabel("Final task", { exact: true }).inputValue(),
    "Present an argument.",
  );
  await page.getByLabel("Sustained language objective").fill("An unsaved edit");
  await page.getByRole("button", { name: "New pathway", exact: true }).click();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  assert.equal(
    await page.getByLabel("Sustained language objective").inputValue(),
    "An unsaved edit",
  );
  await save(page);
  await signIn(page);
  await page.getByRole("button", { name: "Sign out", exact: true }).waitFor();
  assert.equal(remote.length, 0, "sign-in does not upload browser pathways");
  failSave = true;
  await save(page);
  await page
    .getByRole("alert")
    .filter({ hasText: "A browser copy is saved" })
    .waitFor();
  assert.equal((await stored(page)).length, 1);
  assert.equal(remote.length, 0);
  failSave = false;
  await save(page);
  await page
    .getByRole("status")
    .filter({ hasText: "Saved in this browser and to your account" })
    .waitFor();
  assert.equal(remote.length, 1);
  const remotePage = await contextFor();
  await remotePage.goto(origin + "/pathway-preview/");
  await signIn(remotePage);
  await remotePage
    .locator(".pathway-library button")
    .filter({ hasText: "Fictional practice unit" })
    .waitFor();
  await remotePage
    .locator(".pathway-library button")
    .filter({ hasText: "Fictional practice unit" })
    .click();
  assert.equal(
    await remotePage.getByLabel("Sustained language objective").inputValue(),
    "An unsaved edit",
  );
  failDelete = true;
  await remotePage.getByRole("button", { name: "Delete", exact: true }).click();
  await remotePage
    .getByRole("button", { name: "Delete pathway", exact: true })
    .click();
  await remotePage.getByRole("alertdialog").getByRole("alert").waitFor();
  assert.equal(remote.length, 1);
  failDelete = false;
  await remotePage
    .getByRole("button", { name: "Delete pathway", exact: true })
    .click();
  await remotePage
    .getByRole("status")
    .filter({ hasText: "Pathway deleted" })
    .waitFor();
  assert.equal(remote.length, 0);
  // Use the already committed template for full editing, print and responsive QA.
  const seed = {
    id: sample.id,
    title: sample.title,
    gradeLevel: sample.gradeLevel,
    savedAt: new Date().toISOString(),
    pathway: sample,
  };
  const printPage = await contextFor([seed]);
  await printPage.goto(origin + "/pathway-preview/");
  await printPage
    .locator(".pathway-library button")
    .filter({ hasText: sample.title })
    .click();
  await printPage
    .locator("details.pathway-stage")
    .nth(2)
    .locator("summary")
    .click();
  await printPage
    .getByLabel("Construct together · lighter frame")
    .fill("This shows that ___. However, ___.");
  await save(printPage);
  await audit(printPage, "editor desktop");
  await printPage.screenshot({ path: path.join(output, "editor-desktop.png") });
  await printPage.emulateMedia({ media: "print" });
  await audit(printPage, "print");
  await printPage.pdf({
    path: path.join(output, "pathway.pdf"),
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    printBackground: true,
  });
  const pageCount = async (file) =>
    (
      (await readFile(file)).toString("latin1").match(/\/Type\s*\/Page\b/g) ??
      []
    ).length;
  assert.equal(
    await pageCount(path.join(output, "pathway.pdf")),
    1,
    "repository template prints on one page",
  );
  const capacity = {
    ...sample,
    title: "Fictional capacity check",
    wordBank: [
      ...sample.wordBank,
      ...["extra one", "extra two", "extra three"].map((word) => ({
        word,
        introducedAt: "reflect",
      })),
    ],
    topics: sample.topics.map((topic, i) => ({
      ...topic,
      words: Array.from(
        { length: 8 },
        (_, n) => `topic ${i + 1} word ${n + 1}`,
      ),
    })),
  };
  const capacityPage = await contextFor([
    { ...seed, title: capacity.title, pathway: capacity },
  ]);
  await capacityPage.goto(origin + "/pathway-preview/");
  await capacityPage
    .locator(".pathway-library button")
    .filter({ hasText: capacity.title })
    .click();
  await capacityPage.emulateMedia({ media: "print" });
  await capacityPage.pdf({
    path: path.join(output, "pathway-capacity.pdf"),
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    printBackground: true,
  });
  assert.equal(
    await pageCount(path.join(output, "pathway-capacity.pdf")),
    1,
    "20 core words, three topics of eight words and three routines fit one page",
  );
  const completeFrame = (label) =>
    `${"Use the words to explain the connection in your own words. ".repeat(7)}${label}`;
  const denseGenerated = {
    ...generatedPathway,
    id: crypto.randomUUID(),
    title: "Fictional dense generated pathway",
    overview: "A generated review fixture with long supplied content. ".repeat(
      30,
    ),
    stages: generatedPathway.stages.map((stage, i) => ({
      ...stage,
      focus: `${"Choose a detail and explain its connection. ".repeat(6)}FOCUS-END-${i}`,
      heavierFrame: completeFrame(`HEAVIER-END-${i}`),
      lighterFrame: completeFrame(`LIGHTER-END-${i}`),
    })),
  };
  const densePage = await contextFor([
    {
      ...seed,
      id: denseGenerated.id,
      title: denseGenerated.title,
      pathway: denseGenerated,
    },
  ]);
  await densePage.goto(origin + "/pathway-preview/");
  await densePage
    .locator(".pathway-library button")
    .filter({ hasText: denseGenerated.title })
    .click();
  await densePage.emulateMedia({ media: "print" });
  const denseFile = path.join(output, "pathway-dense-generated.pdf");
  await densePage.pdf({
    path: denseFile,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    printBackground: true,
  });
  assert.ok(
    (await pageCount(denseFile)) > 1,
    "dense generated pathways continue onto more pages",
  );
  const frontendRequire = createRequire(
    path.join(root, "artifacts/speak-your-lesson/package.json"),
  );
  const { getDocument } = await import(
    pathToFileURL(frontendRequire.resolve("pdfjs-dist/legacy/build/pdf.mjs"))
  );
  const pdf = await getDocument({
    data: new Uint8Array(await readFile(denseFile)),
    isEvalSupported: false,
  }).promise;
  let printed = "";
  try {
    for (let i = 1; i <= pdf.numPages; i++)
      printed += (await (await pdf.getPage(i)).getTextContent()).items
        .map((item) => item.str ?? "")
        .join(" ");
  } finally {
    await pdf.destroy();
  }
  const continuousText = printed.replace(/\s+/g, "");
  for (let i = 0; i < 5; i++)
    for (const label of ["FOCUS", "HEAVIER", "LIGHTER"])
      assert.ok(
        continuousText.includes(`${label}-END-${i}`),
        "complete supplied stage text survives PDF pagination",
      );
  assert.match(printed, /AI-assisted draft/);
  assert.match(printed, /Source categories/);
  await printPage.emulateMedia({ media: "screen" });
  await printPage.setViewportSize({ width: 320, height: 900 });
  await audit(printPage, "320px");
  await printPage.screenshot({ path: path.join(output, "editor-mobile.png") });
  await printPage.addStyleTag({ content: "html{font-size:32px !important}" });
  await audit(printPage, "320px / 200% text");
  // A late account save must finish before delete-all and cannot restore it.
  await page.getByLabel("Unit title", { exact: true }).fill("Queued pathway");
  holdSave = new Promise((resolve) => {
    releaseSave = resolve;
  });
  const admitted = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/api/account/units" &&
      request.method() === "POST",
  );
  await save(page);
  await admitted;
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.locator("a.pathway-back").click();
  assert.match(
    new URL(page.url()).pathname,
    /pathway-preview/,
    "cancelling leave keeps the pending pathway open",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.locator("a.pathway-back").click();
  await page.waitForURL(/\/planner\/?$/);
  await page
    .getByRole("button", { name: "Delete all saved plans", exact: true })
    .click();
  assert.match(await page.getByRole("alertdialog").textContent(), /pathways/);
  await page
    .getByRole("button", { name: "Delete all plans", exact: true })
    .click();
  releaseSave();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  assert.equal(remote.length, 0);
  assert.deepEqual(await stored(page), []);
  const blocked = await contextFor();
  await blocked.goto(origin + "/pathway-preview/");
  await blocked.evaluate((seed) => {
    localStorage.setItem("scaffold-pathway-library", JSON.stringify([seed]));
  }, seed);
  await blocked.reload();
  await blocked
    .locator(".pathway-library button")
    .filter({ hasText: sample.title })
    .click();
  await blocked.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
  await save(blocked);
  await blocked.getByRole("alert").waitFor();
  assert.equal(
    await blocked.getByLabel("Unit title", { exact: true }).inputValue(),
    sample.title,
  );
  assert.deepEqual(errors, []);
  assert.ok(
    !requests.some((r) => /generate/.test(r.path)),
    "no generation calls",
  );
  console.log(
    "PASS: curriculum flow (Word, PDF, text and on-device photo reading, review, name removal, sign-in, questions, labeled draft, no curriculum saved, over-limit counter), setup/edit/save/reload, local privacy removal, no sign-in upload, account retry/cross-device retrieval, deletion retry, queued-save delete-all, blocked storage, keyboard, axe/reflow and one-page template print. No live calls.",
  );
} catch (error) {
  console.error("Browser errors:", errors);
  const page = primaryPage ?? contexts.at(-1)?.pages()[0];
  if (page) {
    await page
      .screenshot({ path: path.join(output, "failure.png"), fullPage: true })
      .catch(() => {});
    console.error(
      (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 5000),
    );
  }
  throw error;
} finally {
  releaseSave?.();
  for (const context of contexts) await context.close();
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
