// Run after building the frontend. Optional: WRITING_PLAN_FIXTURE=/path/to/local.json
// Set RESULTS_PREVIEW_URL to check an existing preview; otherwise a local test server is started.
// The committed fixture is synthetic. User-supplied lesson exports remain local.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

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
      if (!file.startsWith(`${publicDir}${path.sep}`) && file !== publicDir) {
        response.writeHead(404).end();
        return;
      }
      if ((await stat(file).catch(() => null))?.isDirectory())
        file = path.join(file, "index.html");
      const data = await readFile(file).catch(() => null);
      response.writeHead(data ? 200 : 404, {
        "Content-Type": `${mime[path.extname(file)] || "application/octet-stream"}; charset=utf-8`,
      });
      response.end(data || "Not found");
    } catch {
      response.writeHead(500).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
}
const output = path.join(root, "test-results/practical-print");
const { build } = createRequire(
  path.join(root, "artifacts/api-server/package.json"),
)("esbuild");
async function moduleAt(file) {
  const result = await build({
    entryPoints: [path.join(root, file)],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
  );
}
const { DEMO_LESSON_PLAN: sample } = await moduleAt(
  "artifacts/speak-your-lesson/src/data/demo-lesson.ts",
);
const { expectationMismatch, lessonQuickGuide } = await moduleAt(
  "artifacts/speak-your-lesson/src/lib/lesson-presentation.ts",
);
const synthetic = {
  ...sample,
  title:
    "Literary essay openings and closings: introducing a thesis and developing a final message",
  integratedUnitGoal:
    "Students will connect the purpose of introductions and conclusions to the claim and evidence in their literary essay.",
  contentObjective:
    "Students will identify the parts of an introduction and a conclusion and plan (not fully draft) an introduction and conclusion for the class text.",
  languageObjective:
    "Students will use evidence-linking language to write two to four sentences for an introduction and a conclusion.",
  languageFunctionObjective:
    "Students explain how their chosen evidence supports their claim.",
  languageFeatureObjective:
    "Students connect ideas with because and this shows.",
  sentenceFrames: [
    "My interpretation is ____ because ____.",
    "This detail supports my claim because ____.",
    "My final message is ____.",
  ],
  keyVocabulary: ["introduction", "conclusion", "thesis", "evidence", "theme"],
  scaffoldPlan:
    "Teacher move: Make a two-column chart showing the purpose of an introduction and a conclusion. Co-write a short example using students' wording choices. Offer a targeted frame when a student cannot connect a claim to evidence.\nStudent move: Students rehearse their own introduction and final message with a partner, then draft and revise their sentences.\nStudent ownership: Students select evidence and decide how to express their interpretation.",
  scaffoldSummary:
    "Make a two-column purpose chart, then co-write a short example using students' wording choices.",
  warmUp:
    "Quick diagnostic (3 minutes): Ask students what an introduction and a conclusion should do.\n\nTeacher look-fors:\n• Listen for a purpose beyond beginning or ending.\n• Ask students to point to a thesis or final message.\n\nShare (2 minutes): Collect two responses without correcting them yet.",
  mainActivity:
    "Phase 1: Make the target visible (7 minutes)\n1. Show a short introduction and conclusion.\n2. Ask students to name the purpose of each part.\n\nPhase 2: Joint construction (12–15 minutes)\nEvidence gate:\n• If students can name the purpose, use light prompts during joint writing.\n• If students only name beginning and ending, clarify the purpose using the two-column chart.\n\nJoint construction steps:\n1. Ask partners to rehearse two possible sentences.\n2. Write students' suggested wording and discuss which version makes the meaning clearer.\n\nPhase 3: Supported independent practice (12–15 minutes)\nStudents draft their own introduction and conclusion, then revise after partner feedback.\n\nHigh-support path:\n• Offer a short word bank and a single frame if students cannot begin.\n\nMore-independent path:\n• Keep the checklist and invite students to cover the frame.\n\nTeacher circulation moves:\n• Ask which detail best supports the student's own claim.\n• Note whether the student needs rehearsal, a frame, or neither.",
  speakingActivity:
    "Students rehearse their introduction and conclusion with a partner.\n\nSetup:\n• Partner A reads while Partner B listens for the connection to the thesis.\n• Switch roles.\n\nDebrief: Invite two students to share a sentence they revised and explain their choice.",
  exitTicket:
    "Students write one thesis sentence and one conclusion sentence.\n\nSuccess criteria:\n• The sentences express a consistent claim.\n• The evidence supports the interpretation.\n• The wording reflects the student's decisions.",
  teacherNotes:
    "This is a synthetic fixture for testing long lesson layouts, not curriculum guidance.",
  scaffoldFadingPlan:
    "1. Begin with a frame if the student needs it.\n2. Fade when students independently connect an interpretation to relevant evidence.\n3. Keep the checklist while removing the full frame.",
  formativeAssessment:
    "Listen for a claim, a relevant detail, and a connection between them. Record the amount of support the student uses.",
  instructionalReasoning: {
    judgmentStatus: "provisional",
    classroomEvidence:
      "The teacher reports that students can prepare evidence paragraphs. The next task asks for an introduction and a conclusion, but no examples of that work have been supplied. "
        .repeat(3)
        .trim(),
    likelyBarrier:
      "The purpose of an opening and a closing may need clarification before students can choose effective wording. Check students' explanations before selecting the amount of support. "
        .repeat(3)
        .trim(),
    evidenceToGather:
      "Listen to the warm-up explanations and ask students to rehearse one sentence in their own words.",
    studentOwnedWork:
      "Students choose their interpretation, evidence, wording, and revision.",
    fadeWhen:
      "Students independently connect their thesis and final message to relevant story evidence.",
    changeOrIncreaseWhen:
      "If students copy the shared example or only retell events, offer oral rehearsal and one targeted cue, then check again.",
  },
};
const writing = process.env.WRITING_PLAN_FIXTURE
  ? JSON.parse(await readFile(process.env.WRITING_PLAN_FIXTURE, "utf8"))
  : synthetic;
assert.ok(expectationMismatch(writing));
assert.equal(expectationMismatch(sample), null);
assert.equal(
  expectationMismatch({
    ...writing,
    mainActivity: "Students prepare an outline.",
    languageObjective: "Students write a plan and an outline.",
    exitTicket: "Students submit a plan.",
  }),
  null,
);
assert.equal(
  expectationMismatch({
    ...writing,
    mainActivity: "Students will not draft today.",
    languageObjective: "Students explain their plan orally.",
    exitTicket: "Students submit a plan.",
  }),
  null,
);
assert.equal(
  lessonQuickGuide(
    { ...sample, scaffoldSummary: undefined },
    { chosenScaffold: sample.scaffoldPlan },
  ).move,
  sample.scaffoldPlan.split("\n\n")[0],
);

await mkdir(output, { recursive: true });
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await context.addInitScript(() => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    window.__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text) => window.__copied.push(text) },
    });
  });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/access/config")
      return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/lesson-plan/generate")
      return route.fulfill({ json: writing });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    if (url.origin !== origin) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${origin}/planner/`);
  await page.getByTestId("select-grade-level").first().click();
  await page.getByRole("option", { name: "Grade 5", exact: true }).click();
  await page.getByTestId("select-language-support-level").first().click();
  await page.getByRole("option", { name: "High language support", exact: true }).click();
  await page
    .getByTestId("input-topic")
    .first()
    .fill("Writing an introduction and conclusion for a literary essay");
  await page
    .getByTestId("input-notes")
    .first()
    .fill(writing.instructionalReasoning.classroomEvidence);
  await page.getByTestId("button-generate").first().click();
  const results = page.getByTestId("section-results");
  await results
    .getByRole("heading", { name: writing.title, exact: true })
    .waitFor();
  await results.getByTestId("expectation-review").waitFor();
  await results
    .getByRole("button", { name: "Edit expectations", exact: true })
    .click();
  await page.waitForFunction(
    () => document.activeElement.getAttribute("aria-label") === "Edit lesson goal",
  );
  assert.equal(
    await page.evaluate(() =>
      document.activeElement.getAttribute("aria-label"),
    ),
    "Edit lesson goal",
  );
  await results.getByRole("button", { name: "Done", exact: true }).click();
  await results.locator("#plan-rationale > summary").press("Enter");
  await results.locator("#plan-rationale summary").filter({ hasText: "Full support notes" }).press("Enter");
  assert.ok(
    (await results.locator("#plan-rationale").innerText()).includes(
      "Provisional",
    ),
  );
  const proposal = expectationMismatch(writing).draftingGoal;
  await results
    .getByRole("button", { name: "Use this drafting goal", exact: true })
    .click();
  assert.equal(await results.getByTestId("expectation-review").count(), 0);
  await results
    .getByRole("link", { name: "Choose a sentence frame", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  assert.equal(
    await results.locator("#plan-supports").isVisible(),
    true,
  );
  assert.ok(
    (await results.getByTestId("lesson-goal").innerText()).includes(proposal),
  );
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0].lesson
          .contentObjective,
    ),
    proposal,
  );
  assert.equal(
    await results.locator("#lesson-flow h4.lesson-plan-phase").count(),
    3,
  );
  assert.ok(
    (await results.getByTestId("evidence-to-watch").innerText()).includes(
      writing.instructionalReasoning.fadeWhen,
    ),
  );
  for (const width of [360, 390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    assert.deepEqual(
      await results
        .locator("p, h2, h3, h4, h5")
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (node) =>
                node.getBoundingClientRect().height &&
                node.scrollWidth > node.clientWidth + 1,
            )
            .map((node) => node.textContent),
        ),
      [],
    );
  }
  await results.getByRole("button", { name: "Copy plan", exact: true }).click();
  assert.ok(
    (await page.evaluate(() => window.__copied.at(-1))).includes(proposal),
  );
  assert.ok(
    !(await page.evaluate(() => window.__copied.at(-1))).includes(
      "plan (not fully draft)",
    ),
  );
  await page.setViewportSize({ width: 390, height: 1000 });
  await results
    .getByTestId("lesson-goal")
    .evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(output, "writing-mobile.png") });
  await results
    .locator("#lesson-flow")
    .evaluate((node) => node.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(output, "writing-flow-mobile.png") });
  await results.getByRole("button", { name: "Print teacher plan", exact: true }).click();
  assert.equal(await page.getByRole("dialog").getByRole("checkbox", { name: "Include reasoning", exact: true }).isChecked(), false);
  await page.getByRole("dialog").getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await page.emulateMedia({ media: "print" });
  const defaultPdf = await page.pdf({ path: path.join(output, "writing-plan-default.pdf"), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false });
  assert.ok((defaultPdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length <= 3, "the existing longer writing fixture fits three teacher pages by default");
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await results.getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Include reasoning", exact: true }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Print teacher plan", exact: true }).click();
  await page.emulateMedia({ media: "print" });
  const printRoot = page.locator(".lesson-print");
  assert.ok(await printRoot.isVisible());
  if (!writing.lessonXray) {
    assert.equal(
      await printRoot
        .locator(".lesson-print-flow")
        .getByRole("heading", { name: "Teaching support", exact: true })
        .count(),
      0,
      "legacy detailed support leaves room for the complete lesson sequence",
    );
    assert.equal(
      await printRoot
        .locator(".lesson-print-reference")
        .getByRole("heading", { name: "Teaching support", exact: true })
        .count(),
      1,
      "legacy detailed support is retained once with the reference notes",
    );
  }
  assert.ok(
    (await printRoot.locator(".lesson-print-overview").innerText()).includes(
      proposal,
    ),
  );
  assert.equal(await printRoot.locator(".lesson-print-review").count(), 0);
  const printed = (await printRoot.textContent()).replace(/\s+/g, " ");
  const resolved = { ...writing, contentObjective: proposal };
  for (const [key, value] of Object.entries(resolved).filter(
    ([, value]) => typeof value === "string",
  )) {
    if (key === "formativeAssessment" && resolved.instructionalReasoning?.evidenceToGather?.trim()) continue;
    if (!value.trim()) continue;
    for (const line of value.split("\n").filter((line) => line.trim())) {
      const content = line
        .replace(/^\s*(?:[•*\-]|\d+\.)\s+/, "")
        .replace(/^Student ownership:\s*/i, "")
        .replace(/\s*\(\s*\d+(?:\s*[–—-]\s*\d+)?\s*(?:minutes?|mins?)\s*\)/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      assert.ok(
        printed.includes(content),
        `print retains: ${content.slice(0, 80)}`,
      );
    }
  }
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: path.join(output, "writing-plan.pdf"),
    format: "A4",
    printBackground: true,
    tagged: true,
    outline: true,
  });
  await writeFile(
    path.join(output, "writing-plan-expected.json"),
    JSON.stringify(resolved, null, 2),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: explicit mismatch review, teacher-approved drafting correction and autosave, complete copy/print, phase headings, colored overview, and 360/390/1440px layouts.",
  );
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
}
