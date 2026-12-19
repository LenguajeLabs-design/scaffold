import assert from "node:assert/strict";

// Fictional, fully intercepted browser checks; never contact a model or account.
export async function runGradeRangeChecks(browser, { origin, sample }) {
  const { scaffoldSummary, instructionalReasoning, ...legacy } = sample;
  const secondary = {
    title: "Fictional business-cycle investigation",
    integratedUnitGoal: "Explain how demand, employment and spending interact in a business cycle.",
    contentObjective: "Explain a possible feedback loop using evidence from a fictional business-cycle graph.",
    languageObjective: "Connect causes and effects while qualifying a claim about a model.",
    languageFunctionObjective: "Explain interacting causes using graph evidence.",
    languageFeatureObjective: "Use because, consequently and may to connect and qualify claims.",
    keyVocabulary: ["demand", "employment", "contraction"],
    sentenceFrames: ["A change in ___ may affect ___ because ___."],
    warmUp: "Notice a change in the fictional graph and share an observation.",
    mainActivity: "Interpret the graph, discuss a possible feedback loop and justify your own explanation using evidence.",
    speakingActivity: "Explain a causal link to a partner, who asks what evidence supports it.",
    exitTicket: "Explain a feedback loop and one limitation of the model.",
    teacherNotes: "Keep the causal reasoning with students; the graph is a fictional model.",
    scaffoldPlan: "Offer a blank causal frame for partner rehearsal; students choose the evidence and connections.",
    scaffoldFadingPlan: "Remove the frame once students explain causal connections independently.",
    formativeAssessment: "Listen for causal reasoning supported by graph evidence.",
    sourcesUsed: [],
  };
  const entries = [1, 2, 3, 4, 5, 9].map(grade => ({
    id: `grade-compatibility-${grade}`, savedAt: "2026-12-19T00:00:00Z",
    title: `Fictional Grade ${grade} saved plan`, gradeLevel: `Grade ${grade}`,
    languageSupportLevel: "1", topic: grade === 9 ? "Business cycles" : "Reading evidence",
    lesson: { ...(grade === 9 ? secondary : legacy), title: `Fictional Grade ${grade} saved plan` },
  }));
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: "reduce" });
  const errors = [];
  const bridgeRequests = [];
  await context.addInitScript(() => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    window.__copied = [];
    window.__printTargets = [];
    window.print = () => window.__printTargets.push(document.querySelector(".planner-page").dataset.printTarget);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => window.__copied.push(text) } });
  });
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/access/config") return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/home-language/generate") {
      const body = route.request().postDataJSON();
      bridgeRequests.push(body);
      return route.fulfill({ json: {
        languages: [{ language: "Spanish", vocabulary: body.keyVocabulary.map(english => ({ english, translation: `Ejemplo: ${english}` })),
          vocabularyWhy: "Connect the English terms to familiar language.",
          preview: ["Analiza un modelo del ciclo económico.", "Explica una conexión usando evidencia."],
          previewWhy: "Preview the reasoning before rehearsing in English." }],
        teacherMove: "Partners who share a language talk first, then share in English using the frame.",
        teacherMoveWhy: "Rehearsal supports participation while students keep the reasoning.",
        reduceWhen: "Move the list to a reference card when students use the English terms independently.",
      } });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(15_000);
  try {
    // Check enum order, all options, keyboard selection and the unchanged defaults.
    const grades = Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`);
    for (const path of ["/planner/", "/classroom-copilot/"]) {
      await page.goto(`${origin}${path}`);
      const picker = page.getByTestId("select-grade-level").first();
      assert.equal(await picker.innerText(), "Grade 3");
      await picker.press("Enter");
      assert.deepEqual(await page.getByRole("option").allTextContents(), grades);
      await page.getByRole("option", { name: "Grade 12", exact: true }).press("Enter");
      assert.equal(await picker.innerText(), "Grade 12");
    }
    await page.evaluate(entries => localStorage.setItem("scaffold-lesson-library", JSON.stringify(entries)), entries);

    async function checkPlan(entry) {
      const results = page.getByTestId("section-results");
      await results.getByRole("heading", { name: entry.lesson.title, exact: true }).waitFor();
      assert.equal(await page.getByTestId("select-grade-level").first().innerText(), entry.gradeLevel);
      await results.getByRole("button", { name: "Copy plan", exact: true }).click();
      const copy = await page.evaluate(() => window.__copied.at(-1));
      for (const text of [entry.gradeLevel, entry.lesson.contentObjective, ...entry.lesson.sentenceFrames]) assert.ok(copy.includes(text), text);
      await results.getByRole("button", { name: "Print teacher plan", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Print teacher plan", exact: true }).click();
      await page.waitForFunction(() => window.__printTargets.at(-1) === "teacher");
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(".lesson-print").isVisible(), true);
      const teacher = await page.locator(".lesson-print").innerText();
      for (const text of [entry.gradeLevel, entry.lesson.contentObjective, ...entry.lesson.sentenceFrames]) assert.ok(teacher.includes(text), text);
      await page.emulateMedia({ media: "screen" });
      await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
      await results.getByRole("button", { name: "Print student page", exact: true }).click();
      await page.waitForFunction(() => window.__printTargets.at(-1) === "student");
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator(".student-print").isVisible(), true);
      assert.equal(await page.locator(".lesson-print").isVisible(), false);
      const student = await page.locator(".student-print").innerText();
      for (const text of [...entry.lesson.sentenceFrames, ...entry.lesson.keyVocabulary]) assert.ok(student.includes(text), text);
      await page.emulateMedia({ media: "screen" });
      await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
      return { copy, teacher, student };
    }
    for (const entry of entries) {
      await page.goto(`${origin}/planner/`);
      await page.getByTestId("button-open-recent-plans").click();
      await page.getByRole("dialog").getByRole("button", { name: new RegExp(entry.title) }).click();
      const saved = await checkPlan(entry);
      const stored = await page.evaluate(id => JSON.parse(localStorage.getItem("scaffold-lesson-library")).find(item => item.id === id), entry.id);
      assert.deepEqual(stored.lesson, entry.lesson, "opening/copying/printing preserves saved lesson content");
      if (entry.gradeLevel === "Grade 9") {
        await page.reload();
        await page.getByTestId("button-open-recent-plans").click();
        await page.getByRole("dialog").getByRole("button", { name: new RegExp(entry.title) }).click();
        await page.getByTestId("section-results").getByRole("heading", { name: entry.title, exact: true }).waitFor();
        assert.equal(await page.getByTestId("select-grade-level").first().innerText(), "Grade 9", "saved Grade 9 restores after reload");
      }
      const share = `u.${Buffer.from(JSON.stringify({ version: 1, plan: entry })).toString("base64url")}`;
      await page.goto(`${origin}/planner/?share=${share}`);
      assert.deepEqual(await checkPlan(entry), saved, "legacy shared link copies and prints identically to the saved plan");
    }

    for (let grade = 6; grade <= 12; grade++) {
      const entry = { ...entries.at(-1), id: `bridge-grade-${grade}`, gradeLevel: `Grade ${grade}`, languageSupportLevel: grade % 2 ? "1" : "2" };
      await page.evaluate(entry => localStorage.setItem("scaffold-lesson-library", JSON.stringify([entry])), entry);
      await page.goto(`${origin}/planner/`);
      await page.getByTestId("button-open-recent-plans").click();
      await page.getByRole("dialog").getByRole("button", { name: new RegExp(entry.title) }).click();
      await page.getByRole("button", { name: "Add home-language support", exact: true }).click();
      const spanish = page.getByRole("button", { name: "Spanish", exact: true });
      if (await spanish.getAttribute("aria-pressed") !== "true") await spanish.click();
      await page.getByRole("button", { name: "Add to this plan", exact: true }).click();
      await page.getByRole("region", { name: "Home-language bridge", exact: true }).waitFor();
      assert.deepEqual(bridgeRequests.at(-1), { gradeLevel: entry.gradeLevel, keyVocabulary: secondary.keyVocabulary, lessonGoal: secondary.contentObjective, languages: ["Spanish"] });
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library"))[0]);
      const { homeLanguageBridge, ...rest } = stored.lesson;
      assert.ok(homeLanguageBridge);
      assert.deepEqual(rest, entry.lesson, "bridge preserves the rest of the secondary plan");
      assert.equal(stored.gradeLevel, entry.gradeLevel);
    }
    assert.deepEqual(errors, []);
    console.log("PASS: Grade 3 defaults, 12 keyboard-selectable grades, Grade 1–5 legacy and Grade 9 saved/shared open-copy-print compatibility, Grade 9 restoration, and Grade 6–12 home-language additions. No live API calls.");
  } finally {
    await context.close();
  }
}
