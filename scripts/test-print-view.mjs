// Print-UI and browser-PDF regression. All lesson content is fictional; no model calls.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import { chromium, webkit } from "playwright";
import { runLessonXrayPrintChecks } from "./lesson-xray-print-checks.mjs";
import { createFakeShareApi } from "./fake-share-api.mjs";
import { checkStudentChecklists } from "./student-checklist-checks.mjs";
import { installPrintEventProbe, runPhonePrintChecks } from "./phone-print-checks.mjs";

const shareApi = createFakeShareApi();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let origin = process.env.RESULTS_PREVIEW_URL;
let server;
if (!origin) {
  const publicDir = path.join(root, "artifacts/speak-your-lesson/dist/public");
  const mime = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
    ".png": "image/png",
  };
  server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://localhost");
      let file = path.resolve(
        publicDir,
        `.${decodeURIComponent(url.pathname)}`,
      );
      if (!file.startsWith(publicDir + path.sep) && file !== publicDir) {
        response.writeHead(404).end();
        return;
      }
      if ((await stat(file).catch(() => null))?.isDirectory())
        file = path.join(file, "index.html");
      const data = await readFile(file).catch(() => null);
      response.writeHead(data ? 200 : 404, {
        "Content-Type": mime[path.extname(file)] || "application/octet-stream",
      });
      response.end(data || "Not found");
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
}
const output = path.join(root, "test-results/print-view");
await mkdir(output, { recursive: true });
const { build } = createRequire(
  path.join(root, "artifacts/api-server/package.json"),
)("esbuild");
const bundled = await build({
  entryPoints: [
    path.join(root, "artifacts/speak-your-lesson/src/data/demo-lesson.ts"),
  ],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { DEMO_LESSON_PLAN: sample } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`
);
const helperBundle = await build({
  stdin: { contents: 'export * from "./artifacts/speak-your-lesson/src/lib/lesson-print-presentation.ts"; export { nextStudentMaterials } from "./artifacts/speak-your-lesson/src/lib/lesson-check-in.ts";', resolveDir: root },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const helpers = await import(
  `data:text/javascript;base64,${Buffer.from(helperBundle.outputFiles[0].text).toString("base64")}`
);
const checklistFixtures = checkStudentChecklists(helpers, sample);
const separated = helpers.splitPrintReasoning(
  "Teacher move: Rehearse first.\n\nWhy: Keep the meaning with students.\nThis continues the supplied reason.",
);
assert.ok(!separated.support.includes("continues"));
assert.ok(separated.reasons[0].includes("This continues the supplied reason."));
assert.equal(
  helpers.fadingListIncludesReadiness(sample.scaffoldFadingPlan),
  true,
);
assert.equal(
  helpers.fadingListIncludesReadiness(
    "1. Offer a frame.\n2. Remove it gradually.",
  ),
  false,
  "keep a separate readiness cue when the list has no condition",
);
assert.equal(
  helpers.fadingListIncludesReadiness(
    "1. Do not fade when students still need the frame.",
  ),
  false,
  "a warning is not a readiness condition",
);
assert.equal(
  helpers.fadingListIncludesReadiness(
    "Fade when: Students explain the link without the frame.",
  ),
  true,
);
assert.equal(
  helpers.fadingTextIncludesAdjustment(
    "Change or increase when: Students cannot explain the link.",
  ),
  true,
);
assert.equal(
  helpers.fadingTextIncludesAdjustment("Remove support slowly."),
  false,
);
assert.equal(
  helpers.studentPrintPrompts({
    ...sample,
    contentObjective:
      "Students will be able to compare two fractions with the same denominator and explain their comparison.",
  }).title,
  "Which fraction is greater?",
);
assert.equal(
  helpers.studentPrintPrompts({
    ...sample,
    contentObjective:
      "Students will explain evaporation using water-level observations and measurements.",
  }).title,
  "Where did the water go?",
);
assert.equal(
  helpers.studentPrintPrompts({
    ...sample,
    contentObjective:
      "Students will " + "explain their ideas in a meaningful way ".repeat(8),
  }).title,
  "My ideas, in my own words",
  "long arbitrary goals never become a whole paragraph in the student title",
);
const timingBundle = await build({
  entryPoints: [
    path.join(root, "artifacts/speak-your-lesson/src/lib/lesson-timing.ts"),
  ],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const timingHelpers = await import(
  `data:text/javascript;base64,${Buffer.from(timingBundle.outputFiles[0].text).toString("base64")}`
);
const suggested = timingHelpers.suggestLessonTiming(50, sample);
assert.deepEqual(suggested.stepMinutes, {
  warmUp: 5,
  mainActivity: 30,
  speakingActivity: 10,
  exitTicket: 5,
});
assert.deepEqual(
  timingHelpers.readLessonTiming(
    {
      ...suggested,
      stepMinutes: { ...suggested.stepMinutes, mainActivity: 29 },
    },
    sample,
  ),
  { ...suggested, stepMinutes: { ...suggested.stepMinutes, mainActivity: 29 } },
  "teacher-entered times survive a mismatched total",
);
assert.deepEqual(
  timingHelpers.readLessonTiming(
    { lessonLength: 50, stepMinutes: { warmUp: 5 } },
    sample,
  ),
  { lessonLength: 50, stepMinutes: { warmUp: 5 } },
  "blank step times remain optional instead of discarding the other times",
);
assert.equal(
  timingHelpers.readLessonTiming(
    { lessonLength: 50, stepMinutes: { mainActivity: "invalid" } },
    sample,
  ),
  undefined,
  "malformed optional timing metadata is ignored",
);
assert.equal(
  timingHelpers.printedStageText(
    "Phase 1 (5 minutes)\nWait after 2 minutes and check again.",
  ),
  "Phase 1\nWait after 2 minutes and check again.",
);
assert.notEqual(
  helpers.studentPrintPrompts({
    ...sample,
    contentObjective:
      "Students will analyze draft introductions and conclusions.",
  }).title,
  "My introduction and conclusion",
  "analyzing a draft does not assign drafting",
);
const writing = {
  ...sample,
  title: "Fictional literary essay: openings and closings",
  integratedUnitGoal:
    "Students connect the purpose of an introduction and conclusion to their essay.",
  contentObjective:
    "Students will draft an introduction and conclusion that express their interpretation of a teacher-supplied text.",
  languageObjective:
    "Students connect their interpretation to a relevant detail using because.",
  languageFunctionObjective: "Students explain their interpretation.",
  languageFeatureObjective: "Students link ideas with because and this shows.",
  keyVocabulary: [
    "introduction",
    "conclusion",
    "interpretation",
    "detail",
    "because",
  ],
  sentenceFrames: [
    "My interpretation is ___ because ___.",
    "This detail shows ___ because ___.",
    "My final message is ___.",
  ],
  warmUp:
    "Warm-up (5 minutes): Ask what an introduction and a conclusion do.\n\nSay: What does the opening help your reader understand?",
  mainActivity:
    "Phase 1: Explore a model (7 minutes)\n1. Read a teacher-supplied opening and closing.\n2. Discuss how they connect to the main idea.\n\nPhase 2: Write together (13 minutes)\n1. Invite students to rehearse wording with a partner.\n2. Co-write using their choices and discuss which wording communicates the idea.\n\nPhase 3: Draft and revise (13 minutes)\n1. Students draft their own opening and closing.\n2. They choose one sentence to revise for meaning.",
  speakingActivity:
    "Partner rehearsal (7 minutes): Partners read their sentences and ask each other which detail supports the interpretation.\n\nPartner says: I understand your idea because you said ___.",
  exitTicket:
    "Exit ticket (5 minutes): Choose an introduction sentence and a conclusion sentence that express the same interpretation.",
  teacherNotes:
    "Materials: A teacher-supplied text, a purpose chart, and the student page.\n\nFictional observation: Students can explain an interpretation aloud and are ready to try an opening and closing in writing.",
  scaffoldSummary:
    "Co-write an opening and closing using students’ wording choices before they draft their own.",
  scaffoldPlan:
    "Teacher move: Co-write an opening and closing using students’ wording choices before they draft their own.\nStudent move: Rehearse, draft, and revise an opening and closing.\nStudent ownership: Students choose their interpretation, details and wording.\nWhy: Oral rehearsal makes the connection visible without supplying the interpretation.",
  scaffoldFadingPlan:
    "Fade when students connect their interpretation and a detail independently. Keep only a short self-check if needed.",
  formativeAssessment:
    "Listen for a consistent interpretation across the opening and closing, with a relevant detail.",
  instructionalReasoning: {
    judgmentStatus: "supported",
    classroomEvidence:
      "Fictional observation: Students can explain an interpretation aloud and are ready to try an opening and closing in writing.",
    likelyBarrier:
      "Connecting the opening and closing in writing may need oral rehearsal.",
    evidenceToGather:
      "Ask students to explain how their chosen detail supports their interpretation.",
    studentOwnedWork:
      "Students choose their interpretation, details and wording.",
    fadeWhen:
      "Fade when students connect their interpretation and a detail independently. Keep only a short self-check if needed.",
    changeOrIncreaseWhen:
      "If the sentences do not connect to the interpretation, return to a short partner rehearsal.",
  },
  sourcesUsed: [],
};
const legacy = {
  title: "Fictional legacy fraction comparison",
  integratedUnitGoal: "",
  contentObjective:
    "Students will explain which fraction is larger using a model.",
  languageObjective:
    "Students compare two fractions using greater than and because.",
  languageFunctionObjective: "",
  languageFeatureObjective: "",
  keyVocabulary: ["fraction", "greater than", "because"],
  sentenceFrames: [
    "___ is greater than ___ because ___.",
    "My model shows ___.",
  ],
  warmUp: "Compare two teacher-supplied fraction models.",
  mainActivity: "Explain which fraction is larger and point to the model.",
  speakingActivity: "Partners take turns explaining their comparisons.",
  exitTicket: "Write a comparison and one reason.",
  teacherNotes: "",
  scaffoldPlan:
    "Offer one comparison frame if the student needs a language cue.",
  scaffoldFadingPlan: "",
  formativeAssessment: "",
  sourcesUsed: [],
};
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
await installPrintEventProbe(context);
await context.addInitScript(() => {
  localStorage.setItem("scaffold-onboarding-seen-v1", "true");
  window.__prints = [];
  window.print = () =>
    window.__prints.push(
      document.querySelector(".planner-page").dataset.printTarget,
    );
});
await context.route("**/api/**", async (route) => {
  assert.ok(!/generate/.test(route.request().url()), "no generation calls");
  if (await shareApi.handle(route, new URL(route.request().url()))) return;
  await route.fulfill({
    json: { requireAccessCode: false, googleClientId: null },
  });
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const pages = [];
async function pdf(name) {
  await page.evaluate(() => document.fonts.ready);
  const bytes = await page.pdf({
    path: path.join(output, name + ".pdf"),
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
    tagged: true,
  });
  const count = (bytes.toString("latin1").match(/\/Type\s*\/Page\b/g) || [])
    .length;
  assert.ok(count > 0);
  pages.push({ name, pages: count });
  return count;
}
async function openFixture(lesson, target = page, gradeLevel = lesson === writing ? "Grade 5" : "Grade 4") {
  const value = {
    version: 1,
    plan: {
      lesson,
      gradeLevel,
      languageSupportLevel: "4",
      topic: "Fictional print verification",
    },
  };
  await target.goto(
    origin +
      "/planner/?share=g." +
      gzipSync(Buffer.from(JSON.stringify(value))).toString("base64url"),
  );
  await target
    .getByRole("heading", { name: lesson.title, exact: true })
    .waitFor();
}
async function verifyDelayedResultFocus() {
  const isolated = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  try {
    await isolated.addInitScript(() => localStorage.setItem("scaffold-onboarding-seen-v1", "true"));
    await isolated.route("**/api/**", route => route.fulfill({ json: { requireAccessCode: false, googleClientId: null } }));
    const target = await isolated.newPage();
    await target.clock.install({ time: new Date("2026-12-08T00:00:00Z") });
    await target.clock.pauseAt(new Date("2026-12-08T00:00:01Z"));
    await openFixture(sample, target);
    const printButton = target.getByRole("button", { name: "Print teacher plan", exact: true });
    await printButton.focus();
    await target.clock.runFor(150);
    assert.equal(await printButton.evaluate(node => node === document.activeElement), true,
      "delayed result scrolling must not steal focus from the teacher's chosen control");
    await target.clock.resume();
    await printButton.press("Enter");
    await target.getByRole("dialog").getByRole("checkbox", { name: "Include reasoning" }).waitFor();
  } finally {
    await isolated.close();
  }
}
async function teacher(reasoning = false, minutes) {
  if (minutes)
    await page.getByRole("spinbutton", { name: /Lesson length/ }).fill("50");
  const before = await page.evaluate(() => window.__prints.length);
  await page
    .getByRole("button", { name: "Print teacher plan", exact: true })
    .press("Enter");
  const dialog = page.getByRole("dialog");
  assert.equal(
    await dialog
      .getByRole("checkbox", { name: "Include reasoning" })
      .isChecked(),
    false,
  );
  if (reasoning)
    await dialog.getByRole("checkbox", { name: "Include reasoning" }).check();
  if (minutes) {
    assert.equal(
      await dialog
        .getByRole("spinbutton", { name: "Main activity minutes", exact: true })
        .inputValue(),
      "30",
    );
    await dialog
      .getByRole("spinbutton", { name: "Warm-up minutes", exact: true })
      .fill("6");
    assert.equal(
      await dialog
        .getByRole("button", { name: "Print teacher plan", exact: true })
        .isEnabled(),
      true,
      "a mismatched step total never blocks printing",
    );
    assert.ok(
      (await dialog.innerText()).includes("Steps add up to 51 of 50 min"),
    );
    await dialog
      .getByRole("button", { name: "Fit to 50 min", exact: true })
      .press("Enter");
    assert.equal(
      await dialog
        .getByRole("spinbutton", { name: "Main activity minutes", exact: true })
        .inputValue(),
      "29",
    );
    assert.equal(
      await dialog
        .getByRole("spinbutton", { name: "Warm-up minutes", exact: true })
        .inputValue(),
      "6",
      "Fit preserves the other step times",
    );
    assert.ok(
      (await dialog.innerText()).includes("Steps add up to 50 of 50 min"),
    );
    await dialog
      .getByRole("spinbutton", { name: "Main activity minutes", exact: true })
      .fill("24");
    assert.ok(
      (await dialog.innerText()).includes("Steps add up to 45 of 50 min"),
    );
  }
  await dialog
    .getByRole("button", { name: "Print teacher plan", exact: true })
    .press("Enter");
  await page.waitForFunction(
    (before) =>
      window.__prints.length === before + 1 &&
      window.__prints.at(-1) === "teacher",
    before,
  );
  await page.emulateMedia({ media: "print" });
}
async function reset() {
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
}
try {
  await runPhonePrintChecks({ browser, origin, fixtures: checklistFixtures, output });
  const safari = await webkit.launch({ headless: true });
  try {
    await runPhonePrintChecks({ browser: safari, origin, fixtures: checklistFixtures, output });
  } finally {
    await safari.close();
  }
  await verifyDelayedResultFocus();
  await page.setContent(
    await readFile(path.join(root, "docs/mockups/print-view.html"), "utf8"),
  );
  await page.pdf({
    path: path.join(output, "mockup-reference.pdf"),
    preferCSSPageSize: true,
    printBackground: true,
    displayHeaderFooter: false,
  });
  await page.goto(origin + "/");
  await page
    .getByRole("button", { name: "Open the complete sample", exact: true })
    .click();
  await page
    .getByRole("heading", { name: sample.title, exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Print teacher plan", exact: true })
    .press("Enter");
  await page
    .getByRole("checkbox", { name: "Include reasoning", exact: true })
    .press("Space");
  assert.equal(
    await page
      .getByRole("checkbox", { name: "Include reasoning", exact: true })
      .isChecked(),
    true,
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .press("Enter");
  await page.waitForFunction(
    () => document.activeElement?.textContent?.trim() === "Print teacher plan",
  );
  for (const [name, lesson] of [
    ["sample", sample],
    ["writing", writing],
    ["legacy", legacy],
  ]) {
    if (name !== "sample") await openFixture(lesson);
    await teacher(
      false,
      name === "sample"
        ? {
            "Warm-up": 5,
            "Main activity": 30,
            "Speaking activity": 10,
            "Exit ticket": 5,
          }
        : undefined,
    );
    const printed = await page.locator(".lesson-print").innerText();
    assert.ok(
      !/No approved unit curriculum profile|Linked to supplied observations; teacher review required|Not recorded/i.test(
        printed,
      ),
    );
    assert.equal(await page.locator(".lesson-print-reasoning").count(), 0);
    assert.ok(await page.locator(".lesson-print").isVisible());
    assert.equal(await page.locator(".student-print").isVisible(), false);
    assert.ok(
      (await pdf(name + "-teacher")) <= 3,
      `${name}: teacher plan at most 3 pages`,
    );
    if (name === "sample") {
      assert.equal(
        await page
          .locator(".lesson-print h2")
          .filter({ hasText: "Classroom notes" })
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator(".lesson-print h2")
          .filter({ hasText: "When to fade or change support" })
          .count(),
        1,
      );
      assert.equal(
        await page
          .locator(".lesson-print h2")
          .filter({ hasText: /^Listen for$/ })
          .count(),
        1,
      );
      const listen = page.locator(".lesson-print-section").filter({
        has: page.getByRole("heading", { name: "Listen for", exact: true }),
      });
      assert.equal(
        await listen.locator("p").count(),
        1,
        "one listening paragraph",
      );
      assert.equal(
        await listen.locator("p").innerText(),
        sample.instructionalReasoning.evidenceToGather,
      );
      assert.ok(
        !printed.includes(sample.formativeAssessment),
        "formative assessment is only a fallback",
      );
      assert.ok(
        !printed.includes("Ready for less support"),
        "the fading list already provides the readiness cue",
      );
      assert.ok(
        !printed.includes(sample.instructionalReasoning.fadeWhen),
        "no duplicate readiness paragraph",
      );
      assert.ok(
        printed.includes(
          sample.scaffoldFadingPlan.split("\n")[1].replace(/^\d+\.\s*/, ""),
        ),
        "the listed readiness condition remains",
      );
      assert.ok(printed.includes("50 minutes"));
      assert.ok(printed.includes("Steps add up to 45 of 50 min"));
      assert.ok(
        printed.includes("24 min"),
        "print preserves the entered main-activity time despite the mismatch",
      );
      assert.equal(
        (printed.match(/Students can retell what happened/g) || []).length,
        1,
        "one classroom observation",
      );
    }
    await reset();
    if (name === "sample") {
      const stored = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("scaffold-lesson-library")).find(
          (entry) =>
            entry.lesson.title === "Explaining what character actions reveal",
        ),
      );
      assert.equal(stored.planSettings.lessonTimings.lessonLength, 50);
      assert.equal(stored.planSettings.lessonTimings.stepMinutes.warmUp, 6);
      assert.equal(stored.planSettings.lessonTimings.stepMinutes.mainActivity, 24);
      await page.reload();
      await page.getByTestId("button-open-recent-plans").click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: new RegExp(sample.title) })
        .click();
      assert.equal(
        await page
          .getByRole("spinbutton", { name: /Lesson length/ })
          .inputValue(),
        "50",
        "saved timing restores when the plan is reopened",
      );
      await page.setViewportSize({ width: 320, height: 900 });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      await page
        .getByRole("button", { name: "Print teacher plan", exact: true })
        .press("Enter");
      const dialogOverflow = await page
        .getByRole("dialog")
        .evaluate((node) => node.scrollWidth > node.clientWidth + 1);
      if (dialogOverflow) {
        await page.screenshot({
          path: path.join(output, "dialog-overflow.png"),
        });
        console.log(
          await page.getByRole("dialog").evaluate((node) => ({
            width: node.clientWidth,
            scroll: node.scrollWidth,
            children: Array.from(node.querySelectorAll("*"))
              .filter((child) => child.scrollWidth > child.clientWidth + 1)
              .map((child) => ({
                tag: child.tagName,
                cls: child.className,
                width: child.clientWidth,
                scroll: child.scrollWidth,
              })),
          })),
        );
      }
      assert.ok(
        await page
          .getByRole("dialog")
          .evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
        "print options reflow at 320px and 200% text",
      );
      const timingDialog = page.getByRole("dialog");
      assert.equal(
        await timingDialog
          .getByRole("spinbutton", {
            name: "Main activity minutes",
            exact: true,
          })
          .inputValue(),
        "24",
        "saved mismatched times reopen unchanged",
      );
      await timingDialog
        .getByRole("spinbutton", { name: "Warm-up minutes", exact: true })
        .fill("100");
      assert.equal(
        await timingDialog
          .getByRole("button", { name: "Fit to 50 min", exact: true })
          .isEnabled(),
        false,
        "Fit cannot create a negative main activity",
      );
      assert.equal(
        await timingDialog
          .getByRole("button", { name: "Print teacher plan", exact: true })
          .isEnabled(),
        true,
        "Print still works when the other steps exceed the lesson length",
      );
      await timingDialog
        .getByRole("spinbutton", { name: "Warm-up minutes", exact: true })
        .fill("6");
      await timingDialog
        .getByRole("spinbutton", { name: "Main activity minutes", exact: true })
        .fill("");
      assert.equal(
        await timingDialog
          .getByRole("button", { name: "Print teacher plan", exact: true })
          .isEnabled(),
        true,
        "an optional blank step also leaves Print available",
      );
      await timingDialog
        .getByRole("button", { name: "Fit to 50 min", exact: true })
        .press("Enter");
      assert.equal(
        await timingDialog
          .getByRole("spinbutton", {
            name: "Main activity minutes",
            exact: true,
          })
          .inputValue(),
        "29",
      );
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Cancel", exact: true })
        .press("Enter");
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "";
      });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole("button", { name: "Share", exact: true }).click();
      await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
      const shareUrl = await page
        .getByRole("textbox", { name: "Share link", exact: true })
        .inputValue();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await page.goto(shareUrl);
      await page
        .getByRole("heading", { name: sample.title, exact: true })
        .waitFor();
      assert.equal(
        await page
          .getByRole("spinbutton", { name: /Lesson length/ })
          .inputValue(),
        "50",
        "share snapshots keep optional timing fields",
      );
      await page
        .getByRole("button", { name: "Print teacher plan", exact: true })
        .click();
      assert.equal(
        await page
          .getByRole("dialog")
          .getByRole("spinbutton", {
            name: "Main activity minutes",
            exact: true,
          })
          .inputValue(),
        "24",
        "shared snapshots preserve mismatched step times",
      );
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Cancel", exact: true })
        .click();
      await page.getByRole("spinbutton", { name: /Lesson length/ }).fill("");
      await teacher();
      assert.equal(
        await page.locator(".lesson-print-minutes").count(),
        0,
        "blank length prints no schedule",
      );
      assert.ok(
        !(await page.locator(".lesson-print-meta").innerText()).includes(
          "minutes",
        ),
      );
      await pdf("sample-without-timing");
      await reset();
    } else {
      assert.equal(
        await page
          .getByRole("spinbutton", { name: /Lesson length/ })
          .inputValue(),
        "",
        "old/untimed plans start with blank length",
      );
    }
    await page
      .getByRole("button", { name: "Print student page", exact: true })
      .press("Enter");
    await page.waitForFunction(() => window.__prints.at(-1) === "student");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".lesson-print").isVisible(), false);
    const student = page.locator(".student-print");
    assert.ok(await student.isVisible());
    assert.ok((await student.innerText()).includes("Name"));
    assert.ok((await student.innerText()).includes("Date"));
    assert.equal(await student.locator(".student-print-checkbox").count(), 3);
    assert.equal(
      await student.locator(".student-print-writing-line").count(),
      lesson.sentenceFrames.length + 3,
    );
    for (const value of [...lesson.sentenceFrames, ...lesson.keyVocabulary])
      assert.ok((await student.innerText()).includes(value));
    assert.ok(
      !(await student.innerText()).includes(
        lesson.teacherNotes || "NOT_PRESENT",
      ),
    );
    assert.equal(
      await pdf(name + "-student"),
      1,
      `${name}: student page is one page`,
    );
    await reset();
  }
  // Docking the phone toolbar must not move a button between press and release.
  await openFixture(sample);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const moved = await page.evaluate(async () => {
      const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const button = [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === "Print student page");
      const bar = document.querySelector(".lesson-result-actions");
      document.activeElement?.blur();
      scrollTo({ top: 0, behavior: "instant" });
      await frames();
      const start = bar.dataset.docked;
      scrollTo({ top: button.getBoundingClientRect().top + scrollY, behavior: "instant" });
      const before = button.getBoundingClientRect().top;
      button.focus({ preventScroll: true });
      await frames();
      return { start, end: bar.dataset.docked, pixels: Math.abs(button.getBoundingClientRect().top - before) };
    });
    assert.deepEqual([moved.start, moved.end], ["false", "true"], `${width}px: the toolbar docks`);
    assert.ok(moved.pixels < 1, `${width}px: page jumped ${moved.pixels}px when the toolbar docked`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const originalSequence = [];
  for (const { id, gradeLevel, lesson, oral } of checklistFixtures) {
    await openFixture(lesson, page, gradeLevel);
    await page.setViewportSize({ width: 390, height: 844 });
    // Preserve the exact original CI load/resize/click sequence in the full
    // print suite. Separate fresh-context tests above exercise real touch taps.
    await page.getByRole("button", { name: "Print student page", exact: true }).click();
    await page.waitForFunction(() => window.__prints.at(-1) === "student");
    originalSequence.push({ fixture: id, ...await page.evaluate(() => ({
      prints: window.__prints, events: window.__touchTrace,
    })) });
    await writeFile(path.join(output, "phone-print-original-sequence.json"),
      JSON.stringify(originalSequence, null, 2));
    await page.emulateMedia({ media: "print" });
    const student = page.locator(".planner-page > .student-print");
    const checklist = await student.locator(".student-print-checklist").innerText();
    if (oral) {
      assert.doesNotMatch(checklist, /read my sentence|\bwrit(?:e|ing|ten)\b/i);
      assert.doesNotMatch(await student.locator(".student-print-hint").innerText(), /sentence on the line|write/i);
    } else assert.doesNotMatch(checklist, /measurement/i);
    assert.equal(await pdf(id + "-student"), 1, `${id}: one printed student page`);
    await reset();
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await openFixture(sample);
  const mentorButton = page.getByTestId("mentor-text-link").getByRole("button", { name: /Write a model text in LinguaFlow/ });
  await mentorButton.click();
  const mentorLink = page.getByRole("dialog").getByRole("link", { name: "Open LinguaFlow", exact: true });
  assert.ok(await mentorLink.isVisible(), "model text link shows on screen");
  const mentorUrl = new URL(await mentorLink.getAttribute("href"));
  assert.equal(mentorUrl.origin + mentorUrl.pathname, "https://readlinguaflow.com/teachers/create");
  assert.deepEqual(
    [...mentorUrl.searchParams.keys()].sort(),
    ["from", "grade", "topic", "vocab"].filter(key => key !== "vocab" || sample.keyVocabulary.length).sort(),
    "link pre-fills class-level lesson details only",
  );
  assert.equal(mentorUrl.searchParams.get("grade"), "Grade 4");
  assert.equal(mentorUrl.searchParams.get("topic"), "Fictional print verification");
  assert.equal(await mentorLink.getAttribute("rel"), "noopener noreferrer");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.getByTestId("mentor-text-link").isVisible(), false, "model text link is hidden in print");
  await page.emulateMedia({ media: "screen" });
  await teacher(true);
  assert.ok(
    (await page.locator(".lesson-print").innerText()).includes(
      sample.instructionalReasoning.likelyBarrier,
    ),
  );
  assert.equal(await page.locator(".lesson-print-reasoning").count(), 1);
  await pdf("sample-with-reasoning");
  await reset();
  const fallback = {
    ...writing,
    title: "Fictional listening and fading fallback",
    formativeAssessment:
      "Check whether students connect their interpretation to a detail.\n\nAsk them to explain their choice.",
    scaffoldFadingPlan: "1. Offer a short frame.\n2. Remove parts gradually.",
    instructionalReasoning: {
      ...writing.instructionalReasoning,
      evidenceToGather: " \n ",
      fadeWhen:
        "Remove the frame when students explain their own interpretation using a detail without prompting.",
    },
  };
  await openFixture(fallback);
  await teacher();
  const fallbackListen = page.locator(".lesson-print-section").filter({
    has: page.getByRole("heading", { name: "Listen for", exact: true }),
  });
  assert.equal(
    await fallbackListen.locator("p").count(),
    1,
    "multiline fallback assessment becomes one paragraph",
  );
  assert.equal(
    await fallbackListen.locator("p").innerText(),
    fallback.formativeAssessment.replace(/\s+/g, " "),
  );
  assert.equal(
    await page
      .locator(".lesson-print")
      .getByRole("heading", { name: "Ready for less support", exact: true })
      .count(),
    1,
    "retain the readiness cue when the list does not cover it",
  );
  assert.ok(
    (await page.locator(".lesson-print").innerText()).includes(
      fallback.instructionalReasoning.fadeWhen,
    ),
  );
  await reset();
  const long = {
    ...writing,
    title: "Fictional long lesson flow",
    mainActivity: Array.from(
      { length: 10 },
      (_, i) =>
        `Phase ${i + 1}: Review evidence\n1. ${"Students choose their own interpretation and explain it using a relevant detail. ".repeat(12)}\n2. Keep their wording and the choice of evidence with students.`,
    ).join("\n\n"),
  };
  await openFixture(long);
  await teacher();
  assert.ok(
    (await page.locator(".lesson-print").innerText()).includes(
      "Phase 10: Review evidence",
    ),
  );
  assert.ok(
    (await pdf("long-teacher")) > 3,
    "long content continues instead of being cut off",
  );
  await reset();
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "verification.json"),
    JSON.stringify(
      {
        pages,
        errors,
        checks: [
          "sample plus fictional writing and legacy plans",
          "one-page large-type student worksheets",
          "name/date, goal-based checklist, frame writing lines and three own-sentence lines",
          "optional reasoning default off",
          "deduplicated classroom notes and one fading section",
          "one listening paragraph with assessment fallback; no second readiness cue when the fading list covers it",
          "editable timings print and persist as entered despite a mismatch; Fit adjusts only the main activity; blank length prints no schedule",
          "long flow retained with real page counters",
        ],
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: print options, isolated artifacts, complete frames, one-page student worksheets, three-page teacher plans and untruncated long-plan overflow.",
  );
  console.log(JSON.stringify(pages));
  await runLessonXrayPrintChecks(browser, {
    origin,
    output: path.join(output, "captured-live"),
  });
} catch (error) {
  console.error("Print failure at", new URL(page.url()).pathname);
  const evidence = await page.evaluate(() => ({
    prints: window.__prints, events: window.__touchTrace,
    printTarget: document.querySelector(".planner-page")?.dataset.printTarget,
    focused: document.activeElement?.outerHTML?.slice(0, 800),
    viewport: { width: innerWidth, height: innerHeight }, scrollY,
  }));
  console.error("PRINT FAILURE EVIDENCE", JSON.stringify(evidence));
  await writeFile(path.join(output, "phone-print-full-suite-failure.json"), JSON.stringify(evidence, null, 2));
  await page.screenshot({ path: path.join(output, "print-failure.png") });
  throw error;
} finally {
  await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
}
