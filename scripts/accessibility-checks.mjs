import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import axe from "axe-core";
import { createFakeShareApi } from "./fake-share-api.mjs";

const shareApi = createFakeShareApi();

// Only fictional fixtures and intercepted API responses; no live generation.
export async function runAccessibilityChecks(
  browser,
  { origin, output, sample },
) {
  const generationRequests = [];
  const generated = {
    ...sample,
    scaffoldPlan: `Phase 1: Rehearse\n${sample.scaffoldPlan}\n\nPhase 2: Try independently\nStudents choose their own wording and evidence.`,
  };
  const context = await browser.newContext({
    viewport: { width: 320, height: 900 },
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    window.__a11yPrints = [];
    window.print = () =>
      window.__a11yPrints.push(
        document.querySelector(".planner-page").dataset.printTarget,
      );
  });
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (await shareApi.handle(route, url)) return;
    if (url.pathname === "/api/access/config")
      return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/lesson-plan/generate") {
      generationRequests.push(route.request().postDataJSON());
      return route.fulfill({ json: generated });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  const audits = [];
  const layouts = [];
  const focusChecks = [];
  async function settle() {
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.effect?.getTiming().iterations !== Infinity,
          )
          .map((animation) => animation.finished),
      );
    });
  }
  async function checkFocus(label) {
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    });
    const result = await page.evaluate(() => {
      const node = document.activeElement;
      const rect = node.getBoundingClientRect(),
        style = getComputedStyle(node);
      const x = Math.max(
        0,
        Math.min(
          innerWidth - 1,
          (Math.max(0, rect.left) + Math.min(innerWidth, rect.right)) / 2,
        ),
      );
      const y = Math.max(
        0,
        Math.min(
          innerHeight - 1,
          (Math.max(0, rect.top) + Math.min(innerHeight, rect.bottom)) / 2,
        ),
      );
      const hit = document.elementFromPoint(x, y);
      return {
        tag: node.tagName,
        name:
          node.getAttribute("aria-label") ||
          node.textContent.trim().slice(0, 80),
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        hit: hit?.tagName,
        visible:
          rect.bottom > 0 &&
          rect.top < innerHeight &&
          rect.right > 0 &&
          rect.left < innerWidth,
        unobscured: hit === node || node.contains(hit),
        indicator:
          node.matches(":focus-visible") &&
          (parseFloat(style.outlineWidth) >= 2 || style.boxShadow !== "none"),
      };
    });
    focusChecks.push({ label, ...result });
    assert.ok(
      result.visible && result.unobscured,
      `${label}: focused ${result.tag} ${result.name} is visible and not covered`,
    );
    assert.ok(
      result.indicator,
      `${label}: focused ${result.tag} ${result.name} has a visible indicator`,
    );
  }
  async function tabTo(locator, label) {
    for (let i = 0; i < 150; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => document.activeElement === document.body))
        continue;
      await checkFocus(label);
      if (await locator.evaluate((node) => node === document.activeElement))
        return;
    }
    assert.fail(`${label}: control was not reached with Tab`);
  }
  async function modalKeyboard(
    trigger,
    label,
    { focused = false, returnTo = trigger, role = "dialog" } = {},
  ) {
    if (!focused) await tabTo(trigger, label);
    else
      assert.ok(
        await trigger.evaluate((node) => node === document.activeElement),
        `${label}: the intended menu item is focused`,
      );
    await page.keyboard.press("Enter");
    const dialog = page.getByRole(role);
    await dialog.waitFor();
    await settle();
    await audit(label);
    if (label.includes("200%")) {
      const brokenWords = await dialog
        .locator("h2, label > span")
        .evaluateAll((nodes) =>
          nodes.flatMap((node) => {
            const walker = document.createTreeWalker(
              node,
              NodeFilter.SHOW_TEXT,
            );
            const broken = [];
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
        );
      assert.deepEqual(
        brokenWords,
        [],
        `${label}: short headings and labels retain whole words`,
      );
      await page.screenshot({
        path: path.join(
          output,
          `${label.startsWith("walkthrough") ? "walkthrough" : "print"}-200.png`,
        ),
      });
    }
    const count = await dialog.locator("button,input,textarea,a[href]").count();
    for (let i = 0; i < count + 2; i++) {
      await page.keyboard.press("Tab");
      assert.ok(
        await dialog.evaluate((node) => node.contains(document.activeElement)),
        `${label}: Tab stays inside the dialog`,
      );
      await checkFocus(label);
    }
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    for (
      let i = 0;
      i < 10 &&
      !(await returnTo.evaluate((node) => node === document.activeElement));
      i++
    )
      await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.ok(
      await returnTo.evaluate((node) => node === document.activeElement),
      `${label}: Escape returns focus to its trigger`,
    );
  }
  async function audit(label) {
    await page.evaluate(() => document.fonts.ready);
    await settle();
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(async () => {
      // A portalled listbox is a modal control, not a new document requiring
      // its own H1/main. Audit its rules locally and the full page once closed.
      const { violations, incomplete } = await window.axe.run(
        document.querySelector('[role="listbox"],[role="menu"]') || document,
        {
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
        },
      );
      const compact = (rule) => ({
        id: rule.id,
        impact: rule.impact,
        help: rule.help,
        helpUrl: rule.helpUrl,
        nodes: rule.nodes.map(({ target, failureSummary }) => ({
          target,
          failureSummary,
        })),
      });
      return {
        violations: violations.map(compact),
        incomplete: incomplete.map(compact),
      };
    });
    audits.push({ label, ...result });
    const missingDescriptions = await page
      .locator("[aria-describedby]")
      .evaluateAll((nodes) =>
        nodes.flatMap((node) =>
          node
            .getAttribute("aria-describedby")
            .split(/\s+/)
            .filter((id) => id && !document.getElementById(id)),
        ),
      );
    assert.deepEqual(
      missingDescriptions,
      [],
      `${label}: description references exist`,
    );
    if (
      !(await page
        .locator(
          '[role="dialog"],[role="alertdialog"],[role="listbox"],[role="menu"]',
        )
        .count())
    ) {
      assert.equal(
        await page.getByRole("heading", { level: 1 }).count(),
        1,
        `${label}: one exposed H1`,
      );
    }
    console.log(
      `AXE ${label}: ${result.violations.map(({ id, impact }) => `${id} (${impact})`).join(", ") || "clear"}`,
    );
  }
  async function layout(label) {
    const result = await page.evaluate(() => ({
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      headings: Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"))
        .filter(
          (node) =>
            node.getClientRects().length &&
            !node.closest('[aria-hidden="true"]'),
        )
        .map((node) => ({
          level: Number(node.tagName[1]),
          text: node.textContent.trim(),
        })),
      clippedControls: Array.from(
        document.querySelectorAll(
          'button,input,textarea,[role="combobox"],[role="dialog"]',
        ),
      )
        .filter(
          (node) =>
            node.checkVisibility({ checkVisibilityCSS: true }) &&
            !node.closest('[aria-hidden="true"],[inert]') &&
            (node.scrollWidth > node.clientWidth + 2 ||
              node.getBoundingClientRect().right > innerWidth + 1),
        )
        .map((node) => ({
          tag: node.tagName,
          label:
            node.getAttribute("aria-label") ||
            node.textContent.trim().slice(0, 80),
          width: node.clientWidth,
          scrollWidth: node.scrollWidth,
        })),
    }));
    layouts.push({ label, ...result });
  }
  try {
    await page.goto(origin + "/");
    await audit("homepage · 320px");
    await layout("homepage · 320px");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await audit("homepage · 320px / 200% text");
    await layout("homepage · 320px / 200% text");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await audit("homepage · desktop");
    await page.goto(origin + "/planner/");
    await audit("planner · desktop");
    await page.setViewportSize({ width: 320, height: 900 });
    await audit("planner · 320px");
    await layout("planner · 320px");
    await page.getByTestId("select-grade-level").first().press("Enter");
    assert.equal(
      await page.locator("#root").evaluate((node) => node.inert),
      true,
      "select background cannot receive keyboard focus",
    );
    await audit("grade select · open");
    await page.keyboard.press("Escape");
    assert.equal(
      await page.locator("#root").evaluate((node) => node.inert),
      false,
      "closing the select restores the page",
    );
    await page.getByTestId("button-onboarding").press("Enter");
    await audit("walkthrough dialog");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await layout("walkthrough · 320px / 200% text");
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    await page
      .getByRole("button", { name: "Sign in", exact: true })
      .press("Enter");
    await audit("account dialog");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close", exact: true })
      .press("Enter");
    await page
      .locator("summary")
      .filter({ hasText: "More options" })
      .press("Enter");
    await audit("planner · expanded options");
    await page.getByTestId("button-generate").first().press("Enter");
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-testid="input-notes"]')
          .getAttribute("aria-invalid") === "true",
    );
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.ok(
      await page
        .getByTestId("input-notes")
        .first()
        .evaluate((node) => node === document.activeElement),
      "an invalid request focuses its described field",
    );
    assert.ok(
      await page
        .getByTestId("input-notes")
        .first()
        .evaluate((node) =>
          node
            .getAttribute("aria-describedby")
            .split(/\s+/)
            .some((id) =>
              document
                .getElementById(id)
                ?.textContent.includes("Planning notes are required"),
            ),
        ),
      "the visible notes field is linked to its error and guidance",
    );
    assert.equal(
      await page.getByTestId("input-notes").count(),
      1,
      "only one notes field registers for validation",
    );
    await audit("planner · invalid request");
    await page
      .getByTestId("input-notes")
      .first()
      .fill(
        "Fictional classroom: students locate evidence but need help explaining their connection.",
      );
    await page.getByTestId("button-generate").first().press("Enter");
    await page
      .getByTestId("section-results")
      .getByRole("heading", { name: sample.title, exact: true })
      .waitFor();
    await audit("plan · 320px");
    await layout("plan · 320px");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await audit("plan · 320px / 200% text");
    await layout("plan · 320px / 200% text");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole("button", { name: "Edit plan", exact: true })
      .press("Enter");
    await audit("plan · editing");
    await page
      .getByRole("button", { name: "Done", exact: true })
      .first()
      .press("Enter");
    await page
      .getByRole("button", { name: "Share", exact: true })
      .press("Enter");
    await audit("share dialog");
    await page.keyboard.press("Escape");
    await page.getByRole("spinbutton", { name: /Lesson length/ }).fill("50");
    await page
      .getByRole("button", { name: "Print teacher plan", exact: true })
      .press("Enter");
    await audit("print options");
    await page.setViewportSize({ width: 320, height: 900 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await layout("print options · 320px / 200% text");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Print teacher plan", exact: true })
      .press("Enter");
    await page.waitForFunction(() => window.__a11yPrints.at(-1) === "teacher");
    await page.emulateMedia({ media: "print" });
    await audit("teacher print");
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page
      .getByRole("button", { name: "Print student page", exact: true })
      .press("Enter");
    await page.waitForFunction(() => window.__a11yPrints.at(-1) === "student");
    await page.emulateMedia({ media: "print" });
    await audit("student print");
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page.getByTestId("button-open-recent-plans").press("Enter");
    await audit("recent plans dialog");
    await page.keyboard.press("Escape");
    await page.goto(origin + "/planner/");
    await modalKeyboard(
      page.getByTestId("button-onboarding"),
      "walkthrough keyboard",
    );
    await modalKeyboard(
      page.getByRole("button", { name: "Sign in", exact: true }),
      "account keyboard",
    );
    const grade = page.getByTestId("select-grade-level").first();
    await tabTo(grade, "grade keyboard");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.getByRole("listbox").waitFor({ state: "detached" });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.ok(
      await grade.evaluate((node) => node === document.activeElement),
      "grade selection returns focus",
    );
    const support = page.getByTestId("select-language-support-level").first();
    await tabTo(support, "support keyboard");
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    const notes = page.getByTestId("input-notes").first();
    await tabTo(notes, "lesson notes keyboard");
    await page.keyboard.type(
      "Fictional lesson: students choose a character action and explain it with evidence.",
    );
    await tabTo(
      page.getByTestId("input-topic").first(),
      "optional focus keyboard",
    );
    await page.keyboard.press(
      process.platform === "darwin" ? "Meta+A" : "Control+A",
    );
    await page.keyboard.press("Backspace");
    await tabTo(page.getByTestId("button-generate").first(), "create keyboard");
    await page.keyboard.press("Enter");
    await page
      .getByTestId("section-results")
      .getByRole("heading", { name: sample.title, exact: true })
      .waitFor();
    assert.equal(
      generationRequests.at(-1).topic,
      "Fictional lesson: students choose a character action and explain it with evidence",
      "blank optional focus is derived from the notes without changing the API shape",
    );
    await tabTo(
      page.getByRole("button", { name: "Edit plan", exact: true }),
      "edit keyboard",
    );
    await page.keyboard.press("Enter");
    await checkFocus("edit starts in a field");
    await tabTo(
      page.getByRole("button", { name: "Done", exact: true }).first(),
      "done keyboard",
    );
    await page.keyboard.press("Enter");
    await modalKeyboard(
      page.getByRole("button", { name: "Share", exact: true }),
      "share keyboard",
    );
    await modalKeyboard(
      page.getByRole("button", { name: "Print teacher plan", exact: true }),
      "print keyboard",
    );
    await modalKeyboard(
      page.getByTestId("button-open-recent-plans"),
      "recent plans keyboard",
    );
    const more = page
      .getByRole("button", {
        name: `More options for ${sample.title}`,
        exact: true,
      })
      .first();
    await tabTo(more, "saved-plan menu keyboard");
    await page.keyboard.press("Enter");
    await audit("saved-plan menu");
    await page.keyboard.press("Home");
    await checkFocus("rename menu item");
    await modalKeyboard(
      page.getByRole("menuitem", { name: "Rename", exact: true }),
      "rename keyboard",
      { focused: true, returnTo: more },
    );
    await page.keyboard.press("Enter");
    await page.getByRole("menu").waitFor();
    await settle();
    await page.keyboard.press("End");
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("role") === "menuitem" &&
        document.activeElement.textContent.trim() === "Delete",
    );
    await checkFocus("delete menu item");
    await modalKeyboard(
      page.getByRole("menuitem", { name: "Delete", exact: true }),
      "delete-cancel keyboard",
      { focused: true, returnTo: more, role: "alertdialog" },
    );
    await page.setViewportSize({ width: 320, height: 900 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    await layout("keyboard plan · 320px / 200% text");
    await modalKeyboard(
      page.getByTestId("button-onboarding"),
      "walkthrough keyboard · 320px / 200% text",
    );
    await modalKeyboard(
      page.getByRole("button", { name: "Print teacher plan", exact: true }),
      "print keyboard · 320px / 200% text",
    );
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "";
    });
    for (const result of layouts)
      assert.ok(
        result.scrollWidth <= result.width + 1,
        `${result.label}: no horizontal page overflow`,
      );
    const serious = audits.flatMap(({ label, violations }) =>
      violations
        .filter(({ impact }) => ["serious", "critical"].includes(impact))
        .map((violation) => ({ label, ...violation })),
    );
    assert.deepEqual(serious, [], "no serious or critical axe findings");
    assert.deepEqual(
      audits.flatMap(({ label, violations }) =>
        violations
          .filter(({ id }) => id === "heading-order")
          .map((finding) => ({ label, ...finding })),
      ),
      [],
      "headings follow their section hierarchy, including supplied phases",
    );
  } catch (error) {
    await page.screenshot({
      path: path.join(output, "accessibility-failure.png"),
    });
    throw error;
  } finally {
    await writeFile(
      path.join(output, "accessibility.json"),
      JSON.stringify(
        { axeVersion: axe.version, audits, layouts, focusChecks },
        null,
        2,
      ),
    );
    await context.close();
  }
}
