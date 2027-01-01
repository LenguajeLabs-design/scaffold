import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import axe from "axe-core";
import { createFakeShareApi } from "./fake-share-api.mjs";

const shareApi = createFakeShareApi();

export async function runCheckInChecks(browser, { origin, sample }) {
  const output = path.resolve("test-results/check-in");
  await mkdir(output, { recursive: true });
  const seed = {
    id: "22222222-2222-4222-8222-222222222222",
    savedAt: "2026-12-03T00:00:00Z",
    title: sample.title,
    gradeLevel: "Grade 4",
    languageSupportLevel: "4",
    topic: "Character actions",
    lesson: sample,
  };
  let remote,
    failSave = false,
    saveGate,
    releaseSave;
  const requests = [],
    audits = [],
    pdfs = [];
  const token = `fictional.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.test`;
  async function contextFor(entry = seed) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(
      ({ entry, token }) => {
        localStorage.setItem("scaffold-onboarding-seen-v1", "true");
        if (!localStorage.getItem("scaffold-lesson-library"))
          localStorage.setItem(
            "scaffold-lesson-library",
            JSON.stringify([entry]),
          );
        window.__prints = [];
        window.print = () =>
          window.__prints.push(
            document.querySelector(".planner-page").dataset.printTarget,
          );
        window.__copied = [];
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: async (text) => window.__copied.push(text) },
        });
        window.google = {
          accounts: {
            id: {
              initialize(options) {
                window.__googleOptions = options;
              },
              renderButton(element, options) {
                const button = document.createElement("button");
                button.textContent = "Continue with Google";
                button.onclick = () =>
                  window.__googleOptions.callback({
                    credential: token,
                    state: options.state,
                  });
                element.appendChild(button);
              },
            },
          },
        };
      },
      { entry, token },
    );
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (await shareApi.handle(route, url)) return;
      if (url.pathname === "/api/access/config")
        return route.fulfill({
          json: {
            requireAccessCode: false,
            googleClientId: "fictional.apps.googleusercontent.com",
          },
        });
      if (url.pathname === "/api/access/validate")
        return route.fulfill({ status: 401, json: { error: "Not an admin" } });
      if (url.pathname === "/api/account/lessons") {
        const account = { email: "teacher@example.com", marketingOptIn: false };
        if (route.request().method() === "GET")
          return route.fulfill({
            json: { account, lessons: remote ? [remote] : [] },
          });
        const body = route.request().postDataJSON();
        requests.push(body);
        if (saveGate) {
          const waiting = saveGate;
          saveGate = undefined;
          await waiting;
        }
        if (failSave)
          return route.fulfill({
            status: 503,
            json: { error: "Account unavailable" },
          });
        const settings = {
          ...(remote?.planSettings ?? {}),
          ...body.planSettings,
        };
        for (const key of Object.keys(settings))
          if (settings[key] === null) delete settings[key];
        remote = {
          ...body,
          savedAt: new Date().toISOString(),
          planSettings: settings,
        };
        delete remote.marketingOptIn;
        return route.fulfill({ json: { account, lesson: remote } });
      }
      assert.ok(
        !url.pathname.includes("/generate"),
        "check-in must not call the model",
      );
      if (url.pathname.startsWith("/api/")) {
        if (route.request().method() === "POST")
          assert.ok(
            !JSON.stringify(route.request().postDataJSON()).match(
              /checkIn|with_frame|not_yet|independent/,
            ),
            "no check-in analytics",
          );
        return route.fulfill({ status: 204 });
      }
      if (url.origin !== origin) return route.abort();
      return route.continue();
    });
    return context;
  }
  async function openPlan(page) {
    await page.goto(origin + "/planner/");
    await page.getByTestId("button-open-recent-plans").press("Enter");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: new RegExp(sample.title) })
      .press("Enter");
    await page.locator("#plan-check-in > summary").press("Enter");
  }
  async function audit(page, label) {
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: "tag",
            values: [
              "wcag2a",
              "wcag2aa",
              "wcag21aa",
              "wcag22aa",
              "best-practice",
            ],
          },
        })
      ).violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        targets: nodes.map((n) => n.target),
      })),
    );
    audits.push({ label, violations });
    assert.deepEqual(
      violations.filter(
        (v) =>
          ["serious", "critical"].includes(v.impact) ||
          v.id === "heading-order",
      ),
      [],
      label,
    );
    assert.equal(await page.locator(".lesson-results h1").count(), 1);
    assert.equal(await page.locator(".check-in-preview h1").count(), 0);
  }
  const context = await contextFor({ ...seed, lessonTiming: { lessonLength: 40, stepMinutes: { warmUp: 5, mainActivity: 20, speakingActivity: 10, exitTicket: 5 } } }),
    page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const stored = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("scaffold-lesson-library")).find(
        (entry) => entry.id === "22222222-2222-4222-8222-222222222222",
      ),
    );
  try {
    await openPlan(page);
    const checkIn = page.locator("#plan-check-in");
    assert.equal(await checkIn.getByRole("textbox").count(), 0);
    assert.ok(
      (await checkIn.innerText()).includes(
        "This is a quick note for your planning, not an assessment.",
      ),
    );
    await checkIn
      .getByLabel("Used the frame and added their own idea", { exact: true })
      .press("Space");
    assert.ok((await checkIn.innerText()).includes("Suggested: Hold support"));
    await checkIn
      .getByRole("radio", { name: "Fade", exact: true })
      .press("Space");
    await checkIn
      .getByRole("button", { name: "Save choice and preview student page" })
      .press("Enter");
    let dialog = page.getByRole("dialog");
    assert.equal(await dialog.locator(".student-print-frames").count(), 0);
    assert.equal(
      (await stored()).planSettings.checkIn.choice,
      "fade",
      "teacher override is saved instead of suggested hold",
    );
    assert.deepEqual(
      Object.keys((await stored()).planSettings.checkIn).sort(),
      ["choice", "date"],
    );
    assert.deepEqual(
      (await stored()).lesson,
      sample,
      "check-in never rewrites the lesson",
    );
    await audit(page, "next student preview · 390px");
    await page.screenshot({
      path: path.join(output, "next-page-mobile.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    assert.equal(
      await checkIn
        .getByRole("button", { name: "Save choice and preview student page" })
        .evaluate((n) => n === document.activeElement),
      true,
    );
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await audit(page, `check-in · ${width}px`);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    }
    await page.setViewportSize({ width: 320, height: 1000 });
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "200%"),
    );
    await audit(page, "check-in · 320px / 200% text");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    await page.setViewportSize({ width: 390, height: 1000 });
    await checkIn.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(output, "check-in-mobile.png"),
      fullPage: false,
    });
    const observationCases = [
      ["Explained in their own words without the frame", "fade", 0],
      [
        "Used the frame and added their own idea",
        "hold",
        sample.sentenceFrames.length,
      ],
      ["Copied the frame or model without their own idea", "increase", 1],
      ["Didn't say or write much yet", "hold", sample.sentenceFrames.length],
    ];
    for (const [label, choice, count] of observationCases) {
      await checkIn.getByLabel(label, { exact: true }).check();
      assert.equal(
        await checkIn
          .getByRole("radio", {
            name: choice[0].toUpperCase() + choice.slice(1),
            exact: true,
          })
          .isChecked(),
        true,
      );
      await checkIn
        .getByRole("button", { name: "Save choice and preview student page" })
        .press("Enter");
      dialog = page.getByRole("dialog");
      assert.equal(
        await dialog.locator(".student-print-frames li").count(),
        count,
      );
      await dialog
        .getByRole("button", { name: "Print next student page" })
        .press("Enter");
      await page.waitForFunction(() => window.__prints.at(-1) === "student");
      await page.emulateMedia({ media: "print" });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator(".lesson-print").isVisible(), false);
      const pdf = await page.pdf({
        path: path.join(output, `next-${choice}.pdf`),
        preferCSSPageSize: true,
        printBackground: true,
        displayHeaderFooter: false,
      });
      const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || [])
        .length;
      assert.equal(pages, 1, `next ${choice} is one student page`);
      pdfs.push({ choice, pages });
      await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
      await page.emulateMedia({ media: "screen" });
    }
    await page.reload();
    await openPlan(page);
    assert.ok(
      (await page.locator("#plan-check-in").innerText()).includes(
        "Last planning choice: Hold",
      ),
    );
    assert.equal(
      await page.locator('input[name="lesson-observation"]:checked').count(),
      0,
      "observations are not persisted",
    );
    await page
      .getByRole("button", { name: "Print student page", exact: true })
      .press("Enter");
    await page.waitForFunction(() => window.__prints.at(-1) === "student");
    await page.emulateMedia({ media: "print" });
    assert.equal(
      await page
        .locator(".planner-page > .student-print .student-print-frames li")
        .count(),
      sample.sentenceFrames.length,
      "original student page stays complete",
    );
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page.emulateMedia({ media: "screen" });
    await page
      .getByRole("button", { name: "Share", exact: true })
      .press("Enter");
    await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).press("Enter");
    const shareDialog = page.getByRole("dialog");
    const privateUrl = await shareDialog.getByRole("textbox", { name: "Share link", exact: true }).inputValue();
    assert.equal(
      shareApi.shares.get(new URL(privateUrl).searchParams.get("s")).plan.planSettings.checkIn,
      undefined,
      "a check-in stays private unless the teacher adds class notes",
    );
    await shareDialog.getByRole("checkbox", { name: "Include my class notes" }).press("Space");
    await shareDialog.getByText(/This link shows your classroom observations/).waitFor();
    const sharedUrl = await shareDialog.getByRole("textbox", { name: "Share link", exact: true }).inputValue();
    assert.notEqual(sharedUrl, privateUrl);
    await page.keyboard.press("Escape");
    const shared = await context.newPage();
    await shared.goto(sharedUrl);
    await shared.getByRole("button", { name: /Save.*copy/i }).press("Enter");
    await shared.locator("#plan-check-in > summary").press("Enter");
    await shared.locator("#plan-check-in[open] .lesson-check-in-saved")
      .filter({ hasText: "Last planning choice: Hold" }).waitFor();
    assert.ok(
      (await shared.locator("#plan-check-in").innerText()).includes(
        "Last planning choice: Hold",
      ),
    );
    await shared.close();

    // Sign in through the normal UI using a fictional Google adapter and a shared mock account store.
    await page
      .locator("summary")
      .filter({ hasText: "Save this plan across devices" })
      .press("Enter");
    saveGate = new Promise(resolve => { releaseSave = resolve; });
    const signInSave = page.waitForRequest(request => request.url().endsWith("/api/account/lessons") && request.method() === "POST");
    await page
      .getByRole("button", { name: "Continue with Google", exact: true })
      .press("Enter");
    await signInSave;
    const duringSignIn = page.getByRole("spinbutton", { name: /Lesson length/ });
    await duringSignIn.fill("45"); await duringSignIn.press("Tab");
    releaseSave();
    await page
      .getByText(
        "Saved to your account. You can find this lesson on another device after signing in.",
        { exact: true },
      )
      .waitFor();
    await page.getByText("Settings saved to your account for your other devices.", { exact: true }).waitFor();
    assert.equal(requests[0].planSettings.lessonTimings.lessonLength, 40, "legacy browser timings migrate to account settings");
    assert.equal(remote.planSettings.lessonTimings.lessonLength, 45, "a delayed sign-in save cannot overwrite newer timings");
    const length = page.getByRole("spinbutton", { name: /Lesson length/ });
    await length.fill("50");
    await length.press("Tab");
    await page
      .getByText("Settings saved to your account for your other devices.", {
        exact: true,
      })
      .waitFor();
    assert.equal(remote.planSettings.lessonTimings.lessonLength, 50);
    assert.equal(remote.planSettings.checkIn.choice, "hold");
    failSave = true;
    await length.fill("55");
    await length.press("Tab");
    // Extra toolbar wrapping (for example, with larger text) must not move
    // the next radio between pointer-down and pointer-up when focus changes.
    const wrappedToolbar = await page.addStyleTag({ content: ".lesson-result-actions button { min-height: 110px; }" });
    await page
      .getByRole("button", { name: "Try saving settings again" })
      .waitFor();
    assert.equal((await stored()).planSettings.lessonTimings.lessonLength, 55);
    failSave = false;
    await page
      .getByRole("button", { name: "Try saving settings again" })
      .press("Enter");
    await page
      .getByText("Settings saved to your account for your other devices.", {
        exact: true,
      })
      .waitFor();
    assert.equal(remote.planSettings.lessonTimings.lessonLength, 55);
    saveGate = new Promise((resolve) => {
      releaseSave = resolve;
    });
    const seen = page.waitForRequest(
      (request) =>
        request.url().endsWith("/api/account/lessons") &&
        request.method() === "POST",
    );
    await length.fill("60");
    await length.press("Tab");
    await seen;
    await length.fill("55");
    await length.press("Tab");
    await checkIn
      .getByLabel("Copied the frame or model without their own idea", {
        exact: true,
      })
      .check();
    const holdChoice = checkIn.getByRole("radio", { name: "Hold", exact: true });
    // Put the next pointer target in the mobile toolbar's docking area while
    // focus remains on the previous observation. It must stay clickable.
    await holdChoice.evaluate(async (node) => {
      window.scrollBy(0, node.getBoundingClientRect().top - (innerHeight - 40));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.equal(await holdChoice.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === node;
    }), true, "the mobile toolbar cannot cover the next check-in choice");
    await holdChoice.check();
    assert.equal(await holdChoice.isChecked(), true);
    await wrappedToolbar.evaluate(style => style.remove());
    await checkIn
      .getByRole("button", { name: "Save choice and preview student page" })
      .press("Enter");
    await page.keyboard.press("Escape");
    releaseSave();
    await page
      .getByText("Settings saved to your account for your other devices.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      remote.planSettings.lessonTimings.lessonLength,
      55,
      "delayed saves cannot overwrite newer timing",
    );
    assert.equal(
      remote.planSettings.checkIn.choice,
      "hold",
      "the latest teacher override survives delayed saves",
    );
    const second = await contextFor(),
      device = await second.newPage();
    try {
      await openPlan(device);
      await device
        .locator("summary")
        .filter({ hasText: "Save this plan across devices" })
        .press("Enter");
      await device
        .getByRole("button", { name: "Continue with Google", exact: true })
        .press("Enter");
      await device
        .getByText(
          "Saved to your account. You can find this lesson on another device after signing in.",
          { exact: true },
        )
        .waitFor();
      assert.equal(
        await device
          .getByRole("spinbutton", { name: /Lesson length/ })
          .inputValue(),
        "55",
      );
      assert.ok(
        (await device.locator("#plan-check-in").innerText()).includes(
          "Last planning choice: Hold",
        ),
      );
      const clear = device.getByRole("spinbutton", { name: /Lesson length/ });
      await clear.fill("");
      await clear.press("Tab");
      await device
        .getByText("Settings saved to your account for your other devices.", {
          exact: true,
        })
        .waitFor();
      assert.equal(
        remote.planSettings.lessonTimings,
        undefined,
        "clearing timings keeps check-in",
      );
      assert.equal(remote.planSettings.checkIn.choice, "hold");
    } finally {
      await second.close();
    }
    assert.ok(
      requests.every((r) => !r.lesson.checkIn && !r.lesson.lessonTimings),
    );
    assert.ok(
      requests.every(
        (r) =>
          !r.planSettings?.checkIn ||
          Object.keys(r.planSettings.checkIn).every((k) =>
            ["choice", "date"].includes(k),
          ),
      ),
    );
    assert.deepEqual(errors, []);
    for (const kind of ["long", "sparse", "dense"]) {
      const sparse = kind === "sparse";
      const lesson = sparse
        ? {
            ...sample,
            sentenceFrames: [],
            keyVocabulary: [],
            warmUp: "",
            speakingActivity: "",
            exitTicket: "",
          }
        : kind === "dense" ? {
            ...sample,
            contentObjective: "Students will " + "W".repeat(85),
            sentenceFrames: ["W".repeat(600), "W".repeat(120), "M".repeat(120), "My idea is ____ because ____."],
            keyVocabulary: Array.from({length:8},(_,i)=>"W".repeat(27)+(i+1)),
          } : {
            ...sample,
            sentenceFrames: [
              "An overlong complete frame ".repeat(30),
              "I think ____ because ____. ".repeat(4),
              ...sample.sentenceFrames,
            ],
            keyVocabulary: [
              "A very long vocabulary entry that stays in the original plan",
              ...Array.from(
                { length: 8 },
                (_, i) => `meaningful vocabulary ${i + 1}`,
              ),
            ],
          };
      const extra = await contextFor({ ...seed, lesson }),
        longPage = await extra.newPage();
      try {
        await openPlan(longPage);
        const panel = longPage.locator("#plan-check-in");
        await panel
          .getByLabel("Used the frame and added their own idea", {
            exact: true,
          })
          .check();
        for (const choice of ["fade", "hold", "increase"]) {
          await panel
            .getByRole("radio", {
              name: choice[0].toUpperCase() + choice.slice(1),
              exact: true,
            })
            .check();
          if (choice === "increase") {
            const picker = panel.getByRole("group", { name: "Which frame supports this teaching move?", exact: true });
            if (await picker.count() && !(await picker.getByRole("radio").evaluateAll(nodes => nodes.some(node => node.checked)))) {
              await picker.getByRole("radio", { name: "My idea is ____ because ____.", exact: true }).check();
            }
          }
          await panel
            .getByRole("button", {
              name: "Save choice and preview student page",
            })
            .press("Enter");
          const preview = longPage.getByRole("dialog");
          const frames = await preview
            .locator(".student-print-frames li > p")
            .allTextContents();
          assert.ok(
            frames.every((frame) => lesson.sentenceFrames.includes(frame)),
            "complete supplied frames only, never truncated",
          );
          await preview
            .getByRole("button", { name: "Print next student page" })
            .press("Enter");
          await longPage.waitForFunction(
            () => window.__prints.at(-1) === "student",
          );
          await longPage.emulateMedia({ media: "print" });
          await longPage.evaluate(() => document.fonts.ready);
          const name = `${kind}-${choice}`;
          const bytes = await longPage.pdf({
            path: path.join(output, name + ".pdf"),
            preferCSSPageSize: true,
            printBackground: true,
            displayHeaderFooter: false,
          });
          const pages = (
            bytes.toString("latin1").match(/\/Type\s*\/Page\b/g) || []
          ).length;
          assert.equal(pages, 1, `${name} next student page stays one page`);
          pdfs.push({ choice: name, pages });
          await longPage.evaluate(() =>
            window.dispatchEvent(new Event("afterprint")),
          );
          await longPage.emulateMedia({ media: "screen" });
        }
        const savedLesson = await longPage.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0].lesson);
        const { teachingMoveFrame: savedFrame, ...originalMaterials } = savedLesson;
        assert.deepEqual(originalMaterials, lesson, "choosing a target frame preserves every original material");
        if (savedFrame) assert.ok(lesson.sentenceFrames.includes(savedFrame), "the saved link names a complete original frame");
      } finally {
        await extra.close();
      }
    }
    await writeFile(
      path.join(output, "verification.json"),
      JSON.stringify(
        { audits, pdfs, accountRequests: requests.length },
        null,
        2,
      ),
    );
    console.log(
      "PASS: check-in observations, teacher override, one-page next worksheets, original preservation, keyboard/axe/reflow, reload/share, account timing sync on two devices, failure/retry and clearing. No model calls.",
    );
  } catch (error) {
    await page.screenshot({
      path: path.join(output, "failure.png"),
      fullPage: true,
    });
    await writeFile(
      path.join(output, "failure.txt"),
      await page.locator("body").innerText(),
    );
    throw error;
  } finally {
    await context.close();
  }
}
