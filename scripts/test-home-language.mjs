// Fictional browser/print checks. Every API request is intercepted; no model calls.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile, stat, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import axe from "axe-core";
import {
  largestBridge,
  boundaryText,
} from "./home-language-boundary-fixture.mjs";
import { createFakeShareApi } from "./fake-share-api.mjs";

const shareApi = createFakeShareApi();
const root = process.cwd(),
  dist = path.join(root, "artifacts/speak-your-lesson/dist/public");
const output = path.join(root, "test-results/home-language");
await mkdir(output, { recursive: true });
const { build } = createRequire(
  path.join(root, "artifacts/api-server/package.json"),
)("esbuild");
const built = await build({
  stdin: {
    contents: `export { DEMO_LESSON_PLAN as sample } from './artifacts/speak-your-lesson/src/data/demo-lesson';export * from './artifacts/speak-your-lesson/src/lib/shared-plan';export * from './artifacts/speak-your-lesson/src/lib/home-language-bridge';`,
    resolveDir: root,
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const lib = await import(
  `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
);
const fixtures = JSON.parse(
  await readFile(
    "artifacts/api-server/fixtures/home-language-scenarios.json",
    "utf8",
  ),
);
const largest = {
  lesson: { ...lib.sample, homeLanguageBridge: largestBridge() },
  gradeLevel: "Grade 5",
  languageSupportLevel: "1",
  topic: "Synthetic size boundary",
};
const encodedLargest = await lib.encodeSharedPlan(largest);
assert.deepEqual(
  (await lib.decodeSharedPlan(encodedLargest)).lesson.homeLanguageBridge,
  largest.lesson.homeLanguageBridge,
);
const compressor = globalThis.CompressionStream;
let rawLargest;
try {
  globalThis.CompressionStream = undefined;
  rawLargest = await lib.encodeSharedPlan(largest);
  assert.deepEqual(
    (await lib.decodeSharedPlan(rawLargest)).lesson.homeLanguageBridge,
    largest.lesson.homeLanguageBridge,
  );
} finally {
  globalThis.CompressionStream = compressor;
}
const oversized = {
  ...largest,
  lesson: { ...largest.lesson, mainActivity: boundaryText(300000) },
};
await assert.rejects(
  () => lib.encodeSharedPlan(oversized),
  lib.SharedPlanTooLargeError,
);
await writeFile(
  path.join(output, "share-size-checks.json"),
  JSON.stringify(
    {
      compressedEncodedCharacters: encodedLargest.length,
      uncompressedEncodedCharacters: rawLargest.length,
      limit: lib.MAX_ENCODED_LENGTH,
      oversizedPlanRejected: true,
    },
    null,
    2,
  ),
);
console.log(
  `Largest three-language/12-word bridge: ${encodedLargest.length} encoded characters compressed; ${rawLargest.length} uncompressed; limit ${lib.MAX_ENCODED_LENGTH}.`,
);
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
  try {
    let file = path.resolve(
      dist,
      `.${new URL(req.url, "http://localhost").pathname}`,
    );
    if (!file.startsWith(dist + path.sep)) return res.writeHead(404).end();
    if ((await stat(file).catch(() => null))?.isDirectory())
      file = path.join(file, "index.html");
    const data = await readFile(file).catch(() => null);
    res.writeHead(data ? 200 : 404, {
      "Content-Type": mime[path.extname(file)] || "application/octet-stream",
    });
    res.end(data || "Not found");
  } catch {
    res.writeHead(500).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [index, fixture] of fixtures.entries()) {
    const lesson = {
      ...lib.sample,
      title: `Fictional bridge ${fixture.id}`,
      keyVocabulary: fixture.input.keyVocabulary,
      contentObjective: fixture.input.lessonGoal,
      integratedUnitGoal: fixture.input.lessonGoal,
      ...(index === 0
        ? {
            languageObjective: "Explain a plant observation with a reason.",
            languageFunctionObjective: "Explain an observation.",
            languageFeatureObjective:
              "Use because to connect an idea and a reason.",
            sentenceFrames: [
              "I notice ___.",
              "I think a plant needs ___ because ___.",
            ],
            warmUp:
              "Look at two fictional seedling drawings. Share one observation.",
            mainActivity:
              "Compare the drawings and choose an observation that supports your own explanation of what plants need.",
            speakingActivity:
              "Rehearse your explanation with a partner. Ask which observation supports their idea.",
            exitTicket: "Write your explanation and the observation you chose.",
            teacherNotes:
              "Fictional example. Students choose their own observations and explanations.",
            scaffoldPlan:
              "Offer a word bank and blank causal frame for students to explain their own ideas.",
            scaffoldSummary:
              "Rehearse an explanation with a partner before writing.",
            scaffoldFadingPlan:
              "Move the word bank to a reference card once students use the English words without checking it.",
            formativeAssessment:
              "Listen for an explanation linked to an observation.",
            instructionalReasoning: {
              judgmentStatus: "provisional",
              classroomEvidence:
                "No classroom observations were supplied for this fictional example.",
              likelyBarrier:
                "Students may need a language cue to link an observation and explanation.",
              evidenceToGather:
                "Ask students to explain one observation before selecting further support.",
              studentOwnedWork:
                "Students select the observation and decide what it supports.",
              fadeWhen:
                "Use a reference card once students use the English key words independently.",
              changeOrIncreaseWhen:
                "If the observations are unclear, revisit the drawings before adding a language cue.",
            },
            sourcesUsed: [],
          }
        : {}),
    };
    const entry = {
      id: crypto.randomUUID(),
      savedAt: new Date().toISOString(),
      title: lesson.title,
      gradeLevel: fixture.input.gradeLevel,
      languageSupportLevel: index ? "2" : "1",
      topic: "Fictional lesson",
      lesson,
    };
    const context = await browser.newContext({
      viewport: { width: 1100, height: 1000 },
      reducedMotion: "reduce",
    });
    await context.addInitScript((entry) => {
      if (!localStorage.getItem("bridge-seeded")) {
        localStorage.setItem(
          "scaffold-lesson-library",
          JSON.stringify([entry]),
        );
        localStorage.setItem("bridge-seeded", "true");
      }
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      window.print = () => {};
      window.__copied = [];
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text) => window.__copied.push(text) },
      });
      const token = `fictional.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.test`;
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
    }, entry);
    const requests = [],
      events = [];
    let failure = false;
    let remote;
    const accountSaves = [];
    await context.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (await shareApi.handle(route, u)) return;
      if (u.pathname === "/api/access/config")
        return route.fulfill({
          json: {
            requireAccessCode: false,
            googleClientId: "fictional.apps.googleusercontent.com",
          },
        });
      if (u.pathname === "/api/account/lessons") {
        const account = { email: "teacher@example.com", marketingOptIn: false };
        if (route.request().method() === "GET")
          return route.fulfill({
            json: { account, lessons: remote ? [remote] : [] },
          });
        remote = route.request().postDataJSON();
        accountSaves.push(remote);
        return route.fulfill({ json: { account, lesson: remote } });
      }
      if (u.pathname === "/api/home-language/generate") {
        requests.push(route.request().postDataJSON());
        assert.ok(route.request().headers()["idempotency-key"]);
        return route.fulfill(
          failure
            ? { status: 503, json: { error: "Please try again." } }
            : { json: fixture.bridge },
        );
      }
      if (u.pathname === "/api/events") {
        events.push(route.request().postDataJSON());
        return route.fulfill({ status: 204 });
      }
      if (u.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
      return u.origin === origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      `${origin}/planner/?share=${await lib.encodeSharedPlan(entry)}`,
    );
    await page
      .getByRole("button", { name: "Save my copy", exact: true })
      .click();
    if (index === 0) {
      await page
        .locator("summary")
        .filter({ hasText: "Save this plan across devices" })
        .press("Enter");
      await page
        .getByRole("button", { name: "Continue with Google", exact: true })
        .press("Enter");
      await page
        .getByText(
          "Saved to your account. You can find this lesson on another device after signing in.",
          { exact: true },
        )
        .waitFor();
    }
    await page
      .getByRole("button", { name: "Add home-language support", exact: true })
      .click();
    await page
      .getByText("Only add languages you know students speak.", { exact: true })
      .waitFor();
    for (const name of fixture.input.languages)
      await page.getByRole("button", { name, exact: true }).click();
    // Three-language cap, removal with one click, and a custom language.
    if (index === 0) {
      await page.getByRole("button", { name: "+ Other", exact: true }).click();
      await page.getByLabel("Other language", { exact: true }).fill("Urdu");
      await page
        .getByRole("button", { name: "Add language", exact: true })
        .click();
      assert.equal(
        await page
          .getByRole("button", { name: "French", exact: true })
          .isDisabled(),
        true,
      );
      await page.getByRole("button", { name: "Urdu", exact: true }).click();
    }
    failure = true;
    await page
      .getByRole("button", { name: "Add to this plan", exact: true })
      .click();
    await page.getByRole("alert").waitFor();
    assert.doesNotMatch(
      await page.getByRole("alert").innerText(),
      /HTTP|503/,
      "teachers see a plain message, not a system code",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Spanish", exact: true })
        .getAttribute("aria-pressed"),
      index ? "false" : "true",
    );
    failure = false;
    await page
      .getByRole("button", { name: "Add to this plan", exact: true })
      .click();
    const section = page.getByRole("region", {
      name: "Home-language bridge",
      exact: true,
    });
    await section.waitFor();
    if (index === 0) {
      await page
        .getByText("Settings saved to your account for your other devices.", {
          exact: true,
        })
        .waitFor();
      assert.deepEqual(
        remote.lesson.homeLanguageBridge,
        fixture.bridge,
        "signed-in addition automatically saves generated bridge",
      );
      assert.ok(
        accountSaves.every((body) => !body.languageChoices && !body.languages),
        "remembered picker choices never enter the account payload",
      );
    }
    assert.deepEqual(requests.at(-1), fixture.input);
    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0],
    );
    assert.deepEqual(
      stored.lesson,
      { ...lesson, homeLanguageBridge: fixture.bridge },
      "only optional bridge changes; frames and all other lesson fields are identical",
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Add home-language support", exact: true })
        .count(),
      0,
    );
    if (index === 0)
      assert.equal(await section.locator("[lang=ar][dir=rtl]").count(), 5);
    await page.addScriptTag({ content: axe.source });
    const audit = await page.evaluate(async () => {
      const r = await axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        },
      });
      return r.violations.filter((v) =>
        ["serious", "critical"].includes(v.impact),
      );
    });
    assert.deepEqual(audit, []);
    await page.setViewportSize({ width: 320, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.evaluate(
      () => (document.documentElement.style.fontSize = "200%"),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    await page.setViewportSize({ width: 1100, height: 1000 });
    await page.screenshot({
      path: path.join(output, `${fixture.id}.png`),
      fullPage: true,
    });
    const snapshot = { ...entry, lesson: stored.lesson };
    const encoded = await lib.encodeSharedPlan(snapshot);
    const decoded = await lib.decodeSharedPlan(encoded);
    assert.deepEqual(decoded.lesson.homeLanguageBridge, fixture.bridge);
    await page.goto(`${origin}/planner/?share=${encoded}`);
    await page
      .getByRole("region", { name: "Home-language bridge", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Copy plan", exact: true }).click();
    assert.match(
      (await page.evaluate(() => window.__copied)).at(-1),
      /HOME-LANGUAGE BRIDGE/,
    );
    await page
      .getByRole("button", { name: "Print teacher plan", exact: true })
      .click();
    await page.getByRole("dialog").waitFor();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Print teacher plan|Print now|Print$/ })
      .last()
      .click();
    await page.evaluate(() => document.fonts.ready);
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({
      width: Math.round((180 * 96) / 25.4),
      height: 1000,
    });
    const heights = await page
      .locator(".home-bridge-desk-half")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().height),
      );
    const overflow = await page
      .locator(".home-bridge-desk-half")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.scrollHeight - n.clientHeight),
      );
    assert.ok(
      overflow.every((value) => value <= 1),
      "no desk-card content extends beyond its half page",
    );
    for (const height of heights)
      assert.ok(
        height <= (130 * 96) / 25.4 + 1,
        `desk cards fit half page: ${height}`,
      );
    await page.pdf({
      path: path.join(output, `${fixture.id}-teacher.pdf`),
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });
    await page.emulateMedia({ media: "screen" });
    await page
      .getByRole("button", { name: "Print student page", exact: true })
      .click();
    await page.emulateMedia({ media: "print" });
    assert.equal(
      await page.locator(".home-bridge").first().isVisible(),
      false,
      "English student print excludes bridge",
    );
    await page.pdf({
      path: path.join(output, `${fixture.id}-student.pdf`),
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });
    assert.ok(
      events.every(
        (e) =>
          !["Spanish", "Arabic", "Chinese (Simplified)", "Urdu"].some(language => JSON.stringify(e).includes(language)),
      ),
    );
    assert.deepEqual(errors, []);
    await writeFile(
      path.join(output, `${fixture.id}-metrics.json`),
      JSON.stringify(
        {
          deskHalfHeightsPx: heights,
          apiRequests: requests.length,
          seriousAccessibilityIssues: audit,
        },
        null,
        2,
      ),
    );
    await context.close();
  }
  // Spanish metadata survives saved/shared plans and excludes remembered Spanish.
  {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      localStorage.setItem(
        "scaffold-home-language-choices",
        JSON.stringify(["Spanish", "Mandarin"]),
      );
    });
    await context.route("**/api/**", (r) =>
      r.fulfill({ json: { requireAccessCode: false } }),
    );
    const page = await context.newPage();
    const spanish = {
      ...largest,
      lesson: { ...lib.sample, studentMaterialsLanguage: "es" },
    };
    const encoded = await lib.encodeSharedPlan(spanish);
    assert.equal(
      (await lib.decodeSharedPlan(encoded)).lesson.studentMaterialsLanguage,
      "es",
    );
    await page.goto(`${origin}/planner/?share=${encoded}`);
    await page
      .getByRole("button", { name: "Save my copy", exact: true })
      .click();
    await page
      .getByText("Student materials are already in Spanish.", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Add home-language support", exact: true })
      .click();
    assert.equal(
      await page.getByRole("button", { name: "Spanish", exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByRole("button", { name: "Mandarin", exact: true }).count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "Chinese (Simplified)", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "+ Other", exact: true }).click();
    await page.getByLabel("Other language", { exact: true }).fill("SPANISH");
    assert.equal(
      await page
        .getByRole("button", { name: "Add language", exact: true })
        .isDisabled(),
      true,
    );
    const stored = await page.evaluate(
      () => JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0],
    );
    assert.equal(stored.lesson.studentMaterialsLanguage, "es");
    // Share an oversized saved plan through the real UI: no broken URL is offered.
    await page.evaluate(
      (entry) =>
        localStorage.setItem(
          "scaffold-lesson-library",
          JSON.stringify([entry]),
        ),
      {
        ...oversized,
        id: crypto.randomUUID(),
        savedAt: new Date().toISOString(),
        title: oversized.lesson.title,
      },
    );
    await page.goto(`${origin}/planner/`);
    await page.getByTestId("button-open-recent-plans").click();
    // Open from the library, where the metadata and large content were retained.
    const open = page
      .getByRole("button", { name: new RegExp(oversized.lesson.title) })
      .first();
    await open.click();
    await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("alert").waitFor();
    assert.match(
      await dialog.innerText(),
      /too large for a working share link/,
    );
    assert.equal(
      await dialog
        .getByRole("textbox", { name: "Share link", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await dialog
        .getByRole("button", { name: "Copy link", exact: true })
        .count(),
      0,
    );
    await context.close();
  }
  // Button is absent for every other support level and an old plan with no level.
  // Maximum-size words still fit readable cards, including CJK/Arabic font fallbacks.
  {
    const bridge = structuredClone(fixtures[0].bridge);
    bridge.languages = [
      { ...bridge.languages[1], language: "Arabic", glyph: "نبات" },
      {
        ...bridge.languages[0],
        language: "Chinese (Simplified)",
        glyph: "植物",
      },
      { ...bridge.languages[0], language: "Korean", glyph: "식물" },
    ].map(({ glyph, ...item }) => ({
      ...item,
      cognateTip: undefined,
      cognateWhy: undefined,
      vocabulary: Array.from({ length: 12 }, (_, i) => ({
        english: `${i} ${"long word ".repeat(8)}`.slice(0, 80),
        translation: glyph.repeat(50).slice(0, 100),
      })),
    }));
    const context = await browser.newContext({
      viewport: { width: Math.round((180 * 96) / 25.4), height: 1000 },
    });
    await context.addInitScript(() =>
      localStorage.setItem("scaffold-onboarding-seen-v1", "true"),
    );
    await context.route("**/api/**", (r) =>
      r.fulfill({ json: { requireAccessCode: false } }),
    );
    const page = await context.newPage();
    await page.goto(
      `${origin}/planner/?share=${await lib.encodeSharedPlan({ lesson: { ...lib.sample, homeLanguageBridge: bridge }, gradeLevel: "Grade 5", languageSupportLevel: "1", topic: "Fictional boundary check" })}`,
    );
    await page
      .getByRole("region", { name: "Home-language bridge", exact: true })
      .waitFor();
    await page.emulateMedia({ media: "print" });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator(".home-bridge-desk-half").count(), 18);
    assert.equal(await page.locator(".home-bridge-desk-card").count(), 36);
    const overflow = await page
      .locator(".home-bridge-desk-half")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.scrollHeight - n.clientHeight),
      );
    assert.ok(
      overflow.every((value) => value <= 1),
      `maximum-length card content stays in its half: ${overflow}`,
    );
    const session = await context.newCDPSession(page);
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root: dom } = await session.send("DOM.getDocument");
    const fonts = {};
    for (const lang of ["ar", "zh-Hans", "ko"]) {
      const { nodeId } = await session.send("DOM.querySelector", {
        nodeId: dom.nodeId,
        selector: `.lesson-print .home-bridge-translation[lang="${lang}"]`,
      });
      const result = await session.send("CSS.getPlatformFontsForNode", {
        nodeId,
      });
      fonts[lang] = result.fonts.map((f) => ({
        family: f.familyName,
        glyphs: f.glyphCount,
      }));
      assert.ok(
        result.fonts.some((f) => f.glyphCount > 0),
        `${lang} uses a rendering font`,
      );
    }
    await writeFile(
      path.join(output, "font-and-boundary-checks.json"),
      JSON.stringify({ fonts, halfPageOverflowPx: overflow }, null, 2),
    );
    await context.close();
  }
  for (const level of ["3", "4", "5", "6", ""]) {
    console.log("Checking excluded support:", level || "missing");
    const context = await browser.newContext();
    await context.addInitScript(() =>
      localStorage.setItem("scaffold-onboarding-seen-v1", "true"),
    );
    await context.route("**/api/**", (r) =>
      r.fulfill({ json: { requireAccessCode: false } }),
    );
    const page = await context.newPage();
    const encoded = await lib.encodeSharedPlan({
      lesson: lib.sample,
      gradeLevel: "Grade 4",
      languageSupportLevel: level,
      topic: "Legacy",
    });
    await page.goto(`${origin}/planner/?share=${encoded}`);
    await page
      .getByRole("heading", { name: lib.sample.title, exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Save my copy", exact: true })
      .click();
    assert.equal(
      await page
        .getByRole("button", { name: "Add home-language support", exact: true })
        .count(),
      0,
    );
    await context.close();
  }
  // Choice storage is optional; failed writes/reads must not affect generation.
  const old = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: {
      getItem() {
        throw Error("denied");
      },
      setItem() {
        throw Error("denied");
      },
    },
  });
  assert.deepEqual(lib.readLanguageChoices(), []);
  assert.doesNotThrow(() => lib.rememberLanguageChoices(["Arabic"]));
  if (old) Object.defineProperty(globalThis, "localStorage", old);
  else delete globalThis.localStorage;
  console.log(
    "PASS: intensive/high trigger, moderate/other/missing exclusion, max three, custom language, retry, unchanged frames/lesson, browser/share persistence, Arabic RTL, half-page cards, English student page, no language analytics, accessibility/reflow and blocked storage. No live calls.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
