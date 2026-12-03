import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

/** Captured fictional responses that originally printed as 6–7 teacher pages. */
export async function runLessonXrayPrintChecks(
  browser,
  { origin, output, cases },
) {
  cases ??= JSON.parse(
    await readFile(
      new URL("./fixtures/lesson-xray-live-review.json", import.meta.url),
      "utf8",
    ),
  );
  await mkdir(output, { recursive: true });
  const report = [];
  const plain = (text) =>
    text
      .replace(/^\s*(?:[•]|\d+\.)\s*/gm, "")
      .replace(/\s+/g, " ")
      .trim();
  for (const item of cases) {
    const lesson = item.plan ?? item.previousPlan;
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      window.__prints = [];
      window.print = () =>
        window.__prints.push(
          document.querySelector(".planner-page").dataset.printTarget,
        );
    });
    await context.route("**/api/**", async (route) => {
      assert.ok(
        !route.request().url().includes("generate"),
        "printing must not generate again",
      );
      await route.fulfill({
        json: { requireAccessCode: false, googleClientId: null },
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      const snapshot = {
        version: 1,
        plan: {
          lesson,
          gradeLevel: item.request.gradeLevel,
          languageSupportLevel: item.request.languageSupportLevel,
          topic: item.request.topic,
        },
      };
      const url =
        origin +
        "/planner/?share=g." +
        gzipSync(Buffer.from(JSON.stringify(snapshot))).toString("base64url");
      await page.goto(url);
      await page
        .getByRole("heading", { name: lesson.title, exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Print teacher plan", exact: true })
        .press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("checkbox", { name: "Include reasoning" }).check();
      await dialog
        .getByRole("button", { name: "Print teacher plan", exact: true })
        .press("Enter");
      await page.waitForFunction(() => window.__prints.at(-1) === "teacher");
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => document.fonts.ready);
      const printed = plain(await page.locator(".lesson-print").innerText());
      for (const field of [
        "integratedUnitGoal",
        "contentObjective",
        "languageObjective",
        "languageFunctionObjective",
        "languageFeatureObjective",
      ]) {
        if (lesson[field])
          assert.ok(
            printed.includes(plain(lesson[field])),
            `${item.id}: preserve ${field}`,
          );
      }
      for (const demand of lesson.lessonXray?.demands ?? [])
        assert.ok(printed.includes(plain(demand.sourceQuote)));
      assert.equal(
        await page
          .locator(".lesson-print-overview")
          .getByRole("heading", { name: "Teaching support", exact: true })
          .count(),
        0,
        "detailed support cannot spill onto a mostly empty overview continuation",
      );
      const teacher = await page.pdf({
        path: path.join(output, item.id + "-teacher.pdf"),
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
        tagged: true,
      });
      const count = (bytes) =>
        (bytes.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
      const teacherPages = count(teacher);
      if (item.plan)
        assert.ok(
          teacherPages <= 3,
          `${item.id}: live print target is three teacher pages, got ${teacherPages}`,
        );
      else
        assert.ok(
          teacherPages < (item.id.startsWith("01-") ? 6 : 7),
          `${item.id}: reduce blank-space pagination without dropping content`,
        );
      await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
      await page.emulateMedia({ media: "screen" });
      await page
        .getByRole("button", { name: "Print student page", exact: true })
        .press("Enter");
      await page.waitForFunction(() => window.__prints.at(-1) === "student");
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => document.fonts.ready);
      const studentText = plain(
        await page.locator(".student-print").innerText(),
      );
      for (const value of [...lesson.sentenceFrames, ...lesson.keyVocabulary])
        assert.ok(studentText.includes(plain(value)));
      assert.equal(await page.locator(".lesson-print").isVisible(), false);
      assert.ok(
        (await page.locator(".student-print h1").innerText()).length <= 90,
      );
      const student = await page.pdf({
        path: path.join(output, item.id + "-student.pdf"),
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
        tagged: true,
      });
      assert.equal(
        count(student),
        1,
        `${item.id}: large-type student worksheet remains one page`,
      );
      assert.deepEqual(errors, []);
      report.push({
        id: item.id,
        teacherPages,
        studentPages: 1,
        xrayDemands: lesson.lessonXray?.demands.length ?? 0,
        url,
      });
    } finally {
      await context.close();
    }
  }
  await writeFile(
    path.join(output, "verification.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    "PASS: captured live-response print regressions",
    JSON.stringify(report.map(({ url, ...item }) => item)),
  );
  return report;
}
