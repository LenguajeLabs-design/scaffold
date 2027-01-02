// Local UI checks; generation is fulfilled from fixtures, never a live model.
// Start Vite, then run: node scripts/test-lesson-results.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { createFakeShareApi } from "./fake-share-api.mjs";

const shareApi = createFakeShareApi();

const workspace = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const origin = process.env.RESULTS_PREVIEW_URL || "http://127.0.0.1:5173";
const output = path.join(workspace, "test-results/lesson-results");
const requireApi = createRequire(
  path.join(workspace, "artifacts/api-server/package.json"),
);
const { build } = requireApi("esbuild");
async function bundleModule(relative) {
  const result = await build({
    entryPoints: [path.join(workspace, relative)],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
  );
}
const { DEMO_LESSON_PLAN: sample } = await bundleModule(
  "artifacts/speak-your-lesson/src/data/demo-lesson.ts",
);
const { matchingSentenceFrame } = await bundleModule(
  "artifacts/speak-your-lesson/src/lib/lesson-presentation.ts",
);
assert.equal(
  matchingSentenceFrame(sample.scaffoldPlan, sample.sentenceFrames),
  sample.sentenceFrames[1],
);
assert.equal(
  matchingSentenceFrame("Use a partner rehearsal.", sample.sentenceFrames),
  undefined,
);
assert.equal(
  matchingSentenceFrame(sample.sentenceFrames.join(" "), sample.sentenceFrames),
  undefined,
);
assert.equal(
  matchingSentenceFrame("Ask why and point to a detail.", ["why"]),
  undefined,
);
assert.equal(
  matchingSentenceFrame(
    "Say: «Esta acción revela ___ porque el texto dice ___.»",
    ["Esta acción revela ___ porque el texto dice: «___.»"],
  ),
  "Esta acción revela ___ porque el texto dice: «___.»",
);

await mkdir(output, { recursive: true });
const browsers = [];
const errors = [];
const checks = [];
let generated = sample;

async function setup(browser, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    ...options,
  });
  await context.addInitScript(() => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    // A previous visit to the experimental language demo must not change this sample.
    localStorage.setItem(
      "scaffold-language-preview-v1",
      JSON.stringify({ app: "es", guidance: "es", materials: "es" }),
    );
    window.__copies = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copies.push(text);
        },
      },
    });
    window.print = () => {
      window.__printed = true;
    };
  });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (await shareApi.handle(route, url)) return;
    if (url.pathname === "/api/access/config")
      return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/lesson-plan/generate")
      return route.fulfill({ json: generated });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    if (url.origin !== origin) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page };
}

async function noOverflow(page) {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "no horizontal page overflow",
  );
  assert.deepEqual(
    await page
      .locator(".lesson-results")
      .evaluate((root) =>
        [...root.querySelectorAll("p, textarea, h2, h3, h4")]
          .filter(
            (node) =>
              node.getBoundingClientRect().height &&
              node.scrollWidth > node.clientWidth + 1,
          )
          .map((node) => node.textContent.slice(0, 80)),
      ),
    [],
    "no clipped result text",
  );
}

async function screenshotSection(page, selector, filename) {
  await page
    .locator(selector)
    .evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(output, filename) });
}

async function openDetailsByKeyboard(page, title, key) {
  const summary = page
    .getByTestId("section-results")
    .locator("summary")
    .filter({ hasText: title })
    .first();
  await summary.focus();
  if (await summary.evaluate((element) => element.parentElement.open)) {
    await page.keyboard.press(key);
    assert.equal(await summary.evaluate((element) => element.parentElement.open), false, `${title} collapses with ${key}`);
  }
  await page.keyboard.press(key);
  assert.equal(
    await summary.evaluate((element) => element.parentElement.open),
    true,
    `${title} expands with ${key}`,
  );
}

try {
  const browser = await chromium.launch({ headless: true });
  browsers.push(browser);
  const { page } = await setup(browser);
  await page.goto(origin);
  await page
    .getByRole("button", { name: "Explore sample", exact: true })
    .click();
  const results = page.getByTestId("section-results");
  await results
    .getByRole("heading", { name: sample.title, exact: true })
    .waitFor();
  const languageOptions = page
    .locator("summary")
    .filter({ hasText: "More options" })
    .first();
  async function openLanguageOptions() {
    if (!(await page.getByTestId("input-notes").first().isVisible())) {
      const exit = page.getByRole("button", { name: "Plan my own lesson", exact: true }).first();
      if (await exit.count()) await exit.click();
      else await page.getByRole("button", { name: "Edit your request", exact: true }).click();
    }
    if (
      !(await languageOptions.evaluate((element) => element.parentElement.open))
    )
      await languageOptions.click();
  }
  assert.ok((await results.getByTestId("first-teaching-move").innerText()).includes(sample.scaffoldSummary));
  async function reopenSample() {
    await page.goto(origin);
    await page.getByRole("button", { name: "Explore sample", exact: true }).click();
  }
  await openLanguageOptions();
  const teacherLanguage = page.getByRole("combobox", {
    name: "Teacher guidance",
    exact: true,
  });
  const studentLanguage = page.getByRole("combobox", {
    name: "Student materials",
    exact: true,
  });
  assert.equal(
    await teacherLanguage.inputValue(),
    "en",
    "teacher guidance defaults to English despite legacy Spanish demo preferences",
  );
  assert.equal(
    await studentLanguage.inputValue(),
    "en",
    "student materials default to English",
  );
  await teacherLanguage.selectOption("es");
  await studentLanguage.selectOption("es");
  await reopenSample();
  await results
    .getByRole("heading", {
      name: "Explicar lo que revelan las acciones de los personajes",
      exact: true,
    })
    .waitFor();
  assert.ok(
    (await results.getByTestId("first-teaching-move").innerText()).includes(
      "Señalen una acción del personaje",
    ),
  );
  assert.ok(
    (await results.getByTestId("recommended-frame").innerText()).includes(
      "Esta acción revela",
    ),
  );
  await page.reload();
  await openLanguageOptions();
  assert.equal(
    await teacherLanguage.inputValue(),
    "es",
    "an explicit planner language choice is remembered",
  );
  await teacherLanguage.selectOption("en");
  await studentLanguage.selectOption("en");
  await reopenSample();
  await results
    .getByRole("heading", { name: sample.title, exact: true })
    .waitFor();
  const firstMoveText = await results
    .getByTestId("first-teaching-move")
    .innerText();
  assert.ok(
    firstMoveText.includes(sample.scaffoldSummary),
    "switching back restores the English recommended move, not a stale Spanish diagnosis",
  );
  assert.ok(!firstMoveText.includes("Un paso útil"));
  await results
    .locator("summary")
    .filter({ hasText: "Why this support fits" })
    .click();
  const diagnosis = results.getByTestId("planning-diagnosis");
  await diagnosis.locator("summary").filter({ hasText: "Full support notes" }).click();
  assert.ok(
    (await diagnosis.innerText()).replace(/\s+/g, " ").includes(sample.scaffoldPlan.replace(/\s+/g, " ")),
    "rationale matches the selected language too",
  );
  await results
    .locator("summary")
    .filter({ hasText: "Why this support fits" })
    .click();
  await page.reload();
  await results
    .getByRole("heading", { name: sample.title, exact: true })
    .waitFor();
  assert.ok(
    (await results.getByTestId("first-teaching-move").innerText()).includes(
      sample.scaffoldSummary,
    ),
  );
  checks.push(
    "Legacy Spanish language-demo preferences do not affect the English planner default; explicit language choices persist; switching back synchronizes the recommended move, frames, and rationale.",
  );
  await page.evaluate(() => document.fonts.ready);
  assert.ok(
    await page.evaluate(() =>
      document.fonts.check('600 24px "Instrument Sans"'),
    ),
    "local Instrument Sans loads",
  );
  assert.equal(
    await results
      .getByTestId("recommended-frame")
      .locator(".lesson-result-frame__text")
      .innerText(),
    sample.sentenceFrames[1],
  );
  assert.deepEqual(
    await results.locator("#lesson-flow > ol > li h3").allTextContents(),
    ["Warm-up", "Main activity", "Speaking activity", "Exit ticket"],
  );
  for (const width of [320, 360, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1100 : 844 });
    await noOverflow(page);
    await screenshotSection(
      page,
      ".lesson-result-header",
      `sample-${width}-first.png`,
    );
    await screenshotSection(page, "#lesson-flow", `sample-${width}-flow.png`);
  }
  await page.setViewportSize({ width: 390, height: 1500 });
  await screenshotSection(page, "#lesson-flow", "sample-390-flow-complete.png");
  await page.setViewportSize({ width: 390, height: 844 });
  const tapTargets = await results
    .locator("button, summary, .lesson-result-jumps a")
    .evaluateAll((nodes) =>
      nodes
        .filter((node) => node.getBoundingClientRect().height > 0)
        .filter((node) => node.getBoundingClientRect().height < 44)
        .map((node) => node.textContent),
    );
  assert.deepEqual(
    tapTargets,
    [],
    "all visible result controls have 44px touch height",
  );
  checks.push(
    "Prepared Grade 4 reading sample opened from homepage; 320, 360, 390, 1440px; Instrument Sans; numbered speaking activity; touch targets.",
  );

  await results
    .getByRole("button", { name: "Copy frame", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.__copies.at(-1)),
    sample.sentenceFrames[1],
  );
  await results.getByRole("button", { name: "Copy plan", exact: true }).click();
  const fullCopy = await page.evaluate(() => window.__copies.at(-1));
  assert.ok(
    fullCopy.startsWith(`${sample.title}\n\nGrade 4 · Targeted language support for this task`),
  );
  for (const [field, value] of Object.entries(sample)) {
    if (Array.isArray(value)) {
      for (const item of value)
        assert.ok(fullCopy.includes(item), `copy includes ${field}`);
    } else if (field === "instructionalReasoning") {
      for (const [key, text] of Object.entries(value)) {
        if (key === "judgmentStatus")
          assert.ok(fullCopy.includes("Linked to supplied observations"));
        else assert.ok(fullCopy.includes(text), `copy includes reasoning ${key}`);
      }
    } else assert.ok(fullCopy.includes(value), `copy includes full ${field}`);
  }
  await results
    .getByRole("button", { name: "Copy Warm-up", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.__copies.at(-1)),
    `Warm-Up\n${sample.warmUp}`,
  );
  await page
    .context()
    .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await page.evaluate(() => {
    window.__clipboardStub = navigator.clipboard;
    delete navigator.clipboard;
  });
  await results
    .getByRole("button", { name: "Copy frame", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    sample.sentenceFrames[1],
    "native clipboard receives the exact frame",
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: window.__clipboardStub,
    });
  });
  await openDetailsByKeyboard(
    page,
    "Lesson goal and language objective",
    "Enter",
  );
  assert.ok(await results.getByTestId("student-materials").isVisible());
  await openDetailsByKeyboard(page, "Full teaching support and notes", "Space");
  await openDetailsByKeyboard(page, "Why this support fits", "Enter");
  assert.ok(
    await results
      .getByText(sample.contentObjective, { exact: true })
      .first()
      .isVisible(),
  );
  assert.equal(
    await results.locator(".lesson-result-all-frames > li").count(),
    3,
  );
  await results
    .getByRole("button", { name: "Copy sentence frames", exact: true })
    .click();
  assert.equal(
    await page.evaluate(() => window.__copies.at(-1)),
    sample.sentenceFrames
      .map((frame, index) => `${index + 1}. ${frame}`)
      .join("\n"),
  );
  checks.push(
    "Frame, stage, all-frame and full-plan clipboard text; Enter/Space native disclosure keyboard operation.",
  );

  await results.getByRole("button", { name: "Edit plan", exact: true }).click();
  const updatedTitle = "Edited character actions lesson";
  await results
    .getByRole("textbox", { name: "Edit lesson title", exact: true })
    .fill(updatedTitle);
  await results
    .getByRole("textbox", { name: "Edit Speaking activity", exact: true })
    .fill("Partners choose their own action and justify it with evidence.");
  await results
    .getByRole("textbox", { name: "Edit sentence frames", exact: true })
    .fill(`${sample.sentenceFrames.join("\n")}\nMy evidence is ___.`);
  await results.getByRole("button", { name: "Done", exact: true }).click();
  await results
    .getByRole("heading", { name: updatedTitle, exact: true })
    .waitFor();
  await results.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
  const shareDialog = page.getByRole("dialog");
  // The full print check below expects the teacher's notes to travel too.
  await shareDialog.getByRole("checkbox", { name: "Include my class notes" }).click();
  await shareDialog.getByText(/This link shows your classroom observations/).waitFor();
  const shareUrl = await shareDialog.getByRole("textbox", { name: "Share link", exact: true }).inputValue();
  assert.ok(shareUrl.includes("?s="));
  assert.ok(!shareUrl.includes(encodeURIComponent(updatedTitle)) && !shareUrl.includes("share="), "new links carry only a code, not the plan");
  await shareDialog
    .getByRole("button", { name: "Copy link", exact: true })
    .click();
  assert.equal(await page.evaluate(() => window.__copies.at(-1)), shareUrl);
  await page.goto(shareUrl);
  await results
    .getByRole("heading", { name: updatedTitle, exact: true })
    .waitFor();
  await results
    .getByRole("button", { name: "Save my copy", exact: true })
    .click();
  await results
    .getByRole("button", { name: "Edit plan", exact: true })
    .waitFor();
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("scaffold-lesson-library")),
  );
  assert.equal(stored[0].lesson.title, updatedTitle);
  assert.equal(stored[0].lesson.sentenceFrames.length, 4);
  await results.getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Include reasoning", exact: true }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await page.waitForFunction(() => window.__printed === true);
  await page.emulateMedia({ media: "print" });
  const printable = page.locator(".planner-page > .print\\:block");
  assert.ok(await printable.isVisible());
  const printText = (await printable.textContent()).replace(/\s+/g, " ");
  for (const value of [
    updatedTitle,
    sample.integratedUnitGoal,
    sample.contentObjective,
    sample.languageObjective,
    sample.languageFunctionObjective,
    sample.languageFeatureObjective,
    ...sample.keyVocabulary,
    ...sample.sentenceFrames,
    sample.warmUp,
    sample.mainActivity,
    sample.exitTicket,
    "Partners choose their own action and justify it with evidence.",
    sample.teacherNotes,
    sample.scaffoldPlan,
    sample.scaffoldFadingPlan,
    sample.instructionalReasoning.evidenceToGather,
  ]) {
    for (const line of value.split("\n").filter((line) => line.trim())) {
      const content = line
        .replace(/^\s*(?:[•*\-]|\d+\.)\s+/, "")
        .replace(/\s+/g, " ")
        .trim();
      assert.ok(
        printText.includes(content),
        `full print contains ${content.slice(0, 50)}`,
      );
    }
  }
  assert.ok(printText.includes("My evidence is ___."));
  await page.pdf({
    path: path.join(output, "full-plan.pdf"),
    format: "A4",
    printBackground: true,
  });
  await page.emulateMedia({ media: "screen" });
  checks.push(
    "Sample edits; share/copy-link round trip; save shared copy; Print action and full print content including collapsed details.",
  );

  // Use the normal generated-plan UI with local response fixtures.
  const generatedSession = await setup(browser);
  const generatedPage = generatedSession.page;
  async function generateFixture(plan) {
    generated = plan;
    await generatedPage.goto(`${origin}/planner`);
    await generatedPage
      .getByTestId("input-notes")
      .first()
      .fill(
        "Students can retell but need to connect an interpretation to evidence during partner talk.",
      );
    await generatedPage.getByTestId("button-generate").first().click();
    await generatedPage
      .getByTestId("section-results")
      .getByRole("heading", { name: plan.title, exact: true })
      .waitFor();
    await noOverflow(generatedPage);
  }
  const long = {
    ...sample,
    title:
      "Explaining and revising an interpretation of character actions with a partner and choosing the most relevant evidence",
    scaffoldPlan: `${sample.scaffoldPlan}\n\n${"Ask students to choose an action, offer their own interpretation, and explain their evidence to a partner. ".repeat(12)}`,
    mainActivity: `${sample.mainActivity}\n\n${"Keep the interpretation student-owned and ask for an explanation of the chosen evidence. ".repeat(20)}\n\nReference: ${"longword".repeat(24)}`,
    instructionalReasoning: {
      judgmentStatus: "supported",
      classroomEvidence:
        "Students retell, but do not justify an interpretation.",
      likelyBarrier: "Connecting evidence to an interpretation.",
      evidenceToGather: "Listen during partner rehearsal.",
      studentOwnedWork:
        "Students choose the action, interpretation, and detail.",
      fadeWhen: "Students independently explain the connection to evidence.",
      changeOrIncreaseWhen:
        "If students cannot find a relevant detail, offer a focused reread.",
    },
  };
  await generateFixture(long);
  await generatedPage
    .getByTestId("section-results")
    .getByRole("button", { name: "Edit plan", exact: true })
    .click();
  await generatedPage
    .getByRole("textbox", { name: "Edit teacher notes", exact: true })
    .fill("Updated notes saved automatically.");
  assert.equal(
    await generatedPage.evaluate(
      () =>
        JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0].lesson
          .teacherNotes,
    ),
    "Updated notes saved automatically.",
  );
  await generatedPage
    .getByTestId("section-results")
    .getByRole("button", { name: "Done", exact: true })
    .click();
  for (const width of [320, 360, 390, 1440]) {
    await generatedPage.setViewportSize({ width, height: 1000 });
    await noOverflow(generatedPage);
  }
  await generatedPage.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await noOverflow(generatedPage);
  await generatedPage.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await generatedPage.setViewportSize({ width: 390, height: 844 });
  await screenshotSection(generatedPage, "#lesson-flow", "long-text-390.png");
  const minimal = {
    ...sample,
    scaffoldSummary: undefined,
    instructionalReasoning: undefined,
    title: "A plan without optional supports",
    integratedUnitGoal: "",
    languageFunctionObjective: "",
    languageFeatureObjective: "",
    keyVocabulary: [],
    sentenceFrames: [],
    scaffoldPlan: "",
    scaffoldFadingPlan: "",
    formativeAssessment: "",
    teacherNotes: "",
  };
  await generateFixture(minimal);
  for (const width of [320, 360, 390, 1440]) {
    await generatedPage.setViewportSize({ width, height: 1000 });
    await noOverflow(generatedPage);
  }
  await generatedPage.setViewportSize({ width: 390, height: 844 });
  assert.equal(await generatedPage.getByTestId("recommended-frame").count(), 0);
  assert.equal(
    await generatedPage
      .getByRole("heading", { name: "When to fade support", exact: true })
      .count(),
    0,
  );
  assert.equal(
    await generatedPage.locator('a[href="#plan-assessment"]').count(),
    0,
  );
  assert.ok(
    (
      await generatedPage.getByTestId("first-teaching-move").innerText()
    ).includes(minimal.warmUp),
  );
  await openDetailsByKeyboard(
    generatedPage,
    "Lesson goal and language objective",
    "Enter",
  );
  assert.ok(
    await generatedPage
      .getByText("Add a frame in Edit plan if students need a language cue.")
      .isVisible(),
  );
  await generatedPage
    .getByTestId("section-results")
    .getByRole("button", { name: "Edit plan", exact: true })
    .click();
  await generatedPage
    .getByRole("textbox", {
      name: "Edit fade toward independence",
      exact: true,
    })
    .waitFor();
  await screenshotSection(
    generatedPage,
    ".lesson-result-header",
    "missing-optional-390.png",
  );
  const unrelated = {
    ...sample,
    title: "A move without a matching frame",
    scaffoldPlan:
      "Ask students to reread the paragraph and mark their chosen action.",
  };
  await generateFixture(unrelated);
  assert.equal(await generatedPage.getByTestId("recommended-frame").count(), 0);
  checks.push(
    "Generated results use the same component and edits auto-save; long paragraphs/unbroken words at all four widths and 200% text; missing optional content; no guessed frame or absent-target jump.",
  );

  const safari = await webkit.launch({ headless: true });
  browsers.push(safari);
  const safariSession = await setup(safari);
  await safariSession.page.goto(origin);
  await safariSession.page
    .getByRole("button", { name: "Explore sample", exact: true })
    .click();
  await safariSession.page.getByTestId("recommended-frame").waitFor();
  await noOverflow(safariSession.page);
  await openDetailsByKeyboard(
    safariSession.page,
    "Lesson goal and language objective",
    "Enter",
  );
  await safariSession.page.getByRole("button", { name: "Print student page", exact: true }).press("Enter");
  await safariSession.page.waitForFunction(() => window.__printed === true);
  await safariSession.page.emulateMedia({ media: "print" });
  assert.equal(await safariSession.page.locator(".student-print").isVisible(), true);
  assert.equal(await safariSession.page.locator(".lesson-print").isVisible(), false);
  await safariSession.page.emulateMedia({ media: "screen" });
  await safariSession.page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await safariSession.page.waitForFunction(() => document.querySelector(".planner-page").dataset.printTarget === "teacher");
  checks.push("WebKit mobile layout, keyboard disclosures, isolated student print mode, and teacher-mode restoration.");
  assert.deepEqual(errors, [], "no page runtime errors");
  await writeFile(
    path.join(output, "verification.json"),
    JSON.stringify({ origin, checks, errors }, null, 2),
  );
  console.log(checks.map((check) => `PASS: ${check}`).join("\n"));
} catch (error) {
  for (const browser of browsers) {
    for (const page of browser
      .contexts()
      .flatMap((context) => context.pages())) {
      await page
        .screenshot({
          path: path.join(
            output,
            `failure-${browser.browserType().name()}-${page.context().pages().indexOf(page)}.png`,
          ),
          fullPage: true,
        })
        .catch(() => {});
    }
  }
  throw error;
} finally {
  for (const browser of browsers) await browser.close();
}
