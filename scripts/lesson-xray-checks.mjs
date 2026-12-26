import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import axe from "axe-core";
import { createFakeShareApi } from "./fake-share-api.mjs";

const shareApi = createFakeShareApi();

export async function runLessonXrayChecks(browser, { origin, sample }) {
  const output = path.resolve("test-results/lesson-xray");
  await mkdir(output, { recursive: true });
  const scenarios = JSON.parse(
    await readFile(
      "artifacts/api-server/fixtures/instructional-scenarios.json",
      "utf8",
    ),
  );
  const fixture = scenarios.find((item) => item.id === "xray-reading-modes");
  const captured = JSON.parse(
    await readFile("artifacts/api-server/fixtures/xray-long-move.json", "utf8"),
  );
  const xray = {
    demands: [
      {
        id: "read",
        description: "Read and identify a character action.",
        modes: ["reading"],
        sourceQuote: fixture.sourceMaterial.split("\n")[0],
        lineStart: 1,
        lineEnd: 1,
      },
      {
        id: "talk",
        description:
          "Explain an interpretation and listen for supporting evidence.",
        modes: ["speaking", "listening"],
        sourceQuote: fixture.sourceMaterial.split("\n")[1],
        lineStart: 2,
        lineEnd: 2,
      },
      {
        id: "write",
        description: "Link an interpretation to evidence in writing.",
        modes: ["writing"],
        sourceQuote: fixture.sourceMaterial.split("\n")[3],
        lineStart: 4,
        lineEnd: 4,
      },
    ],
    moves: [
      {
        action: captured.lessonXray.moves[0].action,
        why: "Rehearsal helps students test their own evidence connection.",
        demandIds: ["talk", "write"],
        printables: ["frames", "word_bank", "checklist", "writing_lines"],
      },
    ],
  };
  const plan = {
    ...sample,
    title: "Fictional lesson: explaining character actions",
    lessonXray: xray,
  };
  const requests = [],
    metrics = [],
    audits = [];
  async function newContext(response) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      window.__copied = [];
      window.__prints = [];
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text) => window.__copied.push(text) },
      });
      window.print = () =>
        window.__prints.push(
          document.querySelector(".planner-page").dataset.printTarget,
        );
    });
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (await shareApi.handle(route, url)) return;
      if (url.pathname === "/api/access/config")
        return route.fulfill({ json: { requireAccessCode: false } });
      if (url.pathname === "/api/lesson-plan/generate") {
        requests.push(route.request().postDataJSON());
        return route.fulfill({ json: response });
      }
      if (url.pathname === "/api/events") {
        const event = route.request().postDataJSON();
        if (event.event === "first_print_opened") metrics.push(event);
        return route.fulfill({ status: 204 });
      }
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 204 });
      return url.origin === origin ? route.continue() : route.abort();
    });
    return context;
  }
  const context = await newContext(plan);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  async function audit(label) {
    await page.evaluate(() => document.fonts.ready);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => {
      const result = await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: [
            "wcag2a",
            "wcag2aa",
            "wcag21a",
            "wcag21aa",
            "wcag22aa",
            "best-practice",
          ],
        },
      });
      return result.violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        targets: nodes.map((node) => node.target),
      }));
    });
    audits.push({ label, violations: result });
    assert.deepEqual(
      result.filter(
        (item) =>
          ["serious", "critical"].includes(item.impact) ||
          item.id === "heading-order",
      ),
      [],
      `${label}: accessibility`,
    );
    assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
  }
  try {
    await page.goto(origin + "/planner/");
    await page.getByTestId("select-grade-level").press("Enter");
    await page
      .getByRole("option", { name: fixture.gradeLevel, exact: true })
      .press("Enter");
    await page.getByTestId("select-language-support-level").press("Enter");
    await page
      .getByRole("option", { name: "Targeted language support", exact: true })
      .press("Enter");
    await page
      .getByTestId("input-source-material")
      .fill(fixture.sourceMaterial);
    for (const mode of ["speaking", "reading", "writing"]) {
      const input = page.getByTestId(`input-learner-${mode}`);
      await input.fill(fixture.learnerContext[mode]);
      assert.equal(await input.getAttribute("maxlength"), "300");
    }
    await audit("learner inputs · 390px");
    await page.screenshot({
      path: path.join(output, "learner-inputs-mobile.png"),
      fullPage: true,
    });
    await page.getByTestId("button-generate").press("Enter");
    const section = page.locator("#lesson-xray");
    await section.waitFor();
    assert.equal(requests.at(-1).notes, "");
    assert.deepEqual(requests.at(-1).learnerContext, fixture.learnerContext);
    assert.equal(requests.at(-1).sourceMaterial, fixture.sourceMaterial);
    assert.ok(
      await page.evaluate(() => {
        const before = (a, b) =>
          Boolean(
            document
              .querySelector(a)
              .compareDocumentPosition(document.querySelector(b)) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          );
        return (
          before("#plan-supports", "#lesson-xray") &&
          before("#lesson-xray", "#plan-overview")
        );
      }),
    );
    assert.equal(await section.locator("blockquote").count(), 3);
    assert.ok(
      (await section.innerText())
        .toLowerCase()
        .includes("speaking · listening"),
    );
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await audit(`X-ray · ${width}px`);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await section.evaluate((node) => node.scrollIntoView({ block: "start" }));
      await page.screenshot({
        path: path.join(output, `xray-${width}.png`),
        fullPage: false,
      });
    }
    await page.setViewportSize({ width: 320, height: 1000 });
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "200%"),
    );
    await audit("X-ray · 320px / 200% text");
    assert.deepEqual(
      await section.getByRole("heading", { level: 2 }).evaluate((node) => {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT),
          broken = [];
        while (walker.nextNode()) {
          const text = walker.currentNode;
          for (const word of text.textContent.matchAll(/[A-Za-z]+/g)) {
            const range = document.createRange();
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            if (range.getClientRects().length > 1) broken.push(word[0]);
          }
        }
        return broken;
      }),
      [],
      "the enlarged X-ray title keeps whole words",
    );
    assert.ok(
      await page
        .locator(".lesson-request-bar")
        .evaluate(
          (node) =>
            node.firstElementChild.getBoundingClientRect().width >=
            node.clientWidth * 0.5,
        ),
      "request text retains a readable column at 200%",
    );
    assert.ok(
      await section
        .locator("blockquote p")
        .first()
        .evaluate((node) => node.clientWidth >= innerWidth * 0.4),
      "enlarged quote text retains usable line width",
    );
    await section.evaluate((node) => node.scrollIntoView({ block: "start" }));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.waitForFunction(
      () =>
        document.querySelector(".lesson-result-actions").dataset.docked ===
        "false",
    );
    await page.screenshot({ path: path.join(output, "xray-200.png") });
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    await page.setViewportSize({ width: 390, height: 1000 });
    await section
      .getByRole("button", { name: "Copy language demands", exact: true })
      .press("Enter");
    assert.ok(
      (await page.evaluate(() => window.__copied.at(-1))).includes(
        xray.demands[2].sourceQuote,
      ),
    );
    await page
      .getByRole("button", { name: "Copy plan", exact: true })
      .press("Enter");
    assert.ok(
      (await page.evaluate(() => window.__copied.at(-1))).includes(
        "What this lesson asks students to do with language",
      ),
    );
    await page
      .getByRole("button", { name: "Edit plan", exact: true })
      .press("Enter");
    const edit = page.getByRole("textbox", {
      name: "Edit language demand 1",
      exact: true,
    });
    await edit.fill("");
    assert.ok(
      await edit.isVisible(),
      "clearing a field does not collapse the editor",
    );
    await edit.fill(
      "Read closely to identify an action and a relevant detail.",
    );
    await page
      .getByRole("button", { name: "Done", exact: true })
      .press("Enter");
    const saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0],
    );
    assert.equal(
      saved.lesson.lessonXray.demands[0].description,
      "Read closely to identify an action and a relevant detail.",
    );
    assert.equal(saved.learnerContext, undefined);
    assert.equal(saved.sourceMaterial, undefined);
    await writeFile(
      path.join(output, "preview-plan.json"),
      JSON.stringify(saved, null, 2),
    );
    await page
      .getByRole("button", { name: "Print teacher plan", exact: true })
      .press("Enter");
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    assert.equal(
      metrics.length,
      0,
      "cancelling print options does not count as printing",
    );
    await page
      .getByRole("button", { name: "Print teacher plan", exact: true })
      .press("Enter");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Print teacher plan", exact: true })
      .press("Enter");
    await page.waitForFunction(() => window.__prints.includes("teacher"));
    await page.emulateMedia({ media: "print" });
    await audit("X-ray · teacher print");
    const printed = await page.locator(".lesson-print").innerText();
    assert.ok(printed.includes(saved.lesson.lessonXray.demands[0].description));
    for (const demand of xray.demands)
      assert.ok(printed.includes(demand.sourceQuote));
    const teacherPdf = await page.pdf({
      path: path.join(output, "xray-teacher.pdf"),
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });
    assert.equal(
      (teacherPdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length,
      3,
      "the compact X-ray fixture still fits three teacher pages",
    );
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page
      .getByRole("button", { name: "Print student page", exact: true })
      .press("Enter");
    await page.waitForFunction(() => window.__prints.includes("student"));
    await page.emulateMedia({ media: "print" });
    await audit("X-ray · student print");
    const student = await page.locator(".student-print").innerText();
    assert.ok(!student.includes("What this lesson asks"));
    assert.ok(!student.includes(xray.demands[0].sourceQuote));
    for (const text of [
      "Check my work",
      "Word bank",
      "Try a sentence frame",
      "Now use my own words",
    ])
      assert.ok(student.includes(text));
    await page.pdf({
      path: path.join(output, "xray-student.pdf"),
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    assert.equal(metrics.length, 1);
    assert.deepEqual(Object.keys(metrics[0]).sort(), [
      "durationMs",
      "event",
      "printTarget",
      "surface",
    ]);
    assert.equal(metrics[0].printTarget, "teacher");
    assert.ok(
      Number.isSafeInteger(metrics[0].durationMs) && metrics[0].durationMs >= 0,
    );
    await page.reload();
    await page.getByTestId("button-open-recent-plans").press("Enter");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Fictional lesson:/ })
      .press("Enter");
    await section.waitFor();
    assert.ok(
      (await section.innerText()).includes(
        saved.lesson.lessonXray.demands[0].description,
      ),
    );
    await page
      .getByRole("button", { name: "Share", exact: true })
      .press("Enter");
    await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).press("Enter");
    const share = await page
      .getByRole("textbox", { name: "Share link", exact: true })
      .inputValue();
    await page.keyboard.press("Escape");
    await writeFile(path.join(output, "preview-url.txt"), share);
    const shared = await newContext(plan);
    const sharedPage = await shared.newPage();
    await sharedPage.goto(share);
    await sharedPage.locator("#lesson-xray").waitFor();
    assert.ok(
      (await sharedPage.locator("#lesson-xray").innerText()).includes(
        saved.lesson.lessonXray.demands[0].description,
      ),
    );
    await sharedPage
      .getByRole("button", { name: "Save my copy", exact: true })
      .press("Enter");
    await sharedPage
      .getByRole("button", { name: "Print student page", exact: true })
      .press("Enter");
    await sharedPage.waitForFunction(() => window.__prints.includes("student"));
    assert.equal(
      metrics.length,
      1,
      "opening saved/shared plans does not invent a creation time",
    );
    await shared.close();
    const fallback = await newContext({
      ...sample,
      title: "Fictional plan without X-ray",
    });
    const fallbackPage = await fallback.newPage();
    await fallbackPage.goto(origin + "/planner/");
    await fallbackPage
      .getByTestId("input-source-material")
      .fill("Explain your idea to a partner.");
    await fallbackPage.getByTestId("button-generate").press("Enter");
    await fallbackPage.getByTestId("section-results").waitFor();
    assert.equal(await fallbackPage.locator("#lesson-xray").count(), 0);
    assert.equal(
      await fallbackPage
        .getByRole("button", { name: "Print teacher plan", exact: true })
        .isEnabled(),
      true,
    );
    await fallback.close();
    const checklist = await newContext({
      ...plan,
      sentenceFrames: [],
      keyVocabulary: [],
      lessonXray: {
        ...xray,
        moves: [
          { ...xray.moves[0], printables: ["checklist", "writing_lines"] },
        ],
      },
    });
    const checklistPage = await checklist.newPage();
    await checklistPage.goto(origin + "/planner/");
    await checklistPage
      .getByTestId("input-source-material")
      .fill(fixture.sourceMaterial);
    await checklistPage.getByTestId("button-generate").press("Enter");
    await checklistPage.locator("#lesson-xray").waitFor();
    assert.ok(
      await checklistPage
        .getByRole("button", { name: "Print student page", exact: true })
        .isEnabled(),
      "checklist/writing-only moves have a usable student page",
    );
    await checklistPage
      .getByRole("button", { name: "Print student page", exact: true })
      .press("Enter");
    await checklistPage.waitForFunction(() =>
      window.__prints.includes("student"),
    );
    await checklistPage.emulateMedia({ media: "print" });
    assert.ok(
      (await checklistPage.locator(".student-print").innerText()).includes(
        "Check my work",
      ),
    );
    assert.equal(
      await checklistPage
        .locator(".student-print-frames, .student-print-bank")
        .count(),
      0,
    );
    assert.equal(metrics.length, 2);
    assert.equal(metrics.at(-1).printTarget, "student");
    await checklist.close();
    assert.deepEqual(errors, []);
    console.log(
      "PASS: X-ray inputs, placement, 320/390/1440px and 200% text, axe, copy/edit/save/share, isolated print, optional fallback, and anonymous first-print timing. No live API calls.",
    );
  } catch (error) {
    await page.screenshot({ path: path.join(output, "failure.png") });
    throw error;
  } finally {
    await writeFile(
      path.join(output, "accessibility.json"),
      JSON.stringify(audits, null, 2),
    );
    await context.close();
  }
}
