import assert from "node:assert/strict";

// Fictional science request; every API call stays inside the test browser.
export async function runSampleExitChecks({ browser, origin, sample }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let available = true;
  let configCheck = null;
  let fail = false;
  const requests = [];
  const science = { ...sample, title: "Cooling water: a science explanation", contentObjective: "Explain why warm water cools using the supplied temperature observations." };
  await context.addInitScript(() => localStorage.setItem("scaffold-onboarding-seen-v1", "true"));
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/access/config" && configCheck) {
      if (await configCheck === "fail") return route.abort();
    }
    if (url.pathname === "/api/access/config") return route.fulfill({ json: { requireAccessCode: false, generationEnabled: available } });
    if (url.pathname === "/api/lesson-plan/generate") {
      requests.push(route.request().postDataJSON());
      return route.fulfill(fail
        ? { status: 503, json: { error: "Planning is temporarily unavailable.", code: "disabled" } }
        : { json: science });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    async function requestScience() {
      await page.getByTestId("input-topic").fill("Grade 4 science: cooling water");
      await page.getByTestId("select-grade-level").click();
      await page.getByRole("option", { name: "Grade 4", exact: true }).click();
      const draft = "Fictional class can describe cooling water but needs help explaining the temperature observations.";
      await page.getByTestId("input-notes").fill(draft);
      await page.getByTestId("button-generate").click();
      await page.waitForFunction(() => document.querySelector('[data-testid="section-results"], [role="alert"]'));
      assert.equal(await page.getByRole("heading", { name: sample.title, exact: true }).count(), 0, "own science request never returns the prepared reading sample");
      assert.equal(requests.at(-1)?.topic, "Grade 4 science: cooling water", "own request reaches live planning");
      assert.equal(requests.at(-1)?.gradeLevel, "Grade 4");
      if (fail) {
        await page.getByText(/Planning is temporarily unavailable.*Your inputs are still here/).waitFor();
        assert.equal(await page.getByTestId("input-notes").inputValue(), draft);
        assert.equal(await page.getByTestId("input-topic").inputValue(), "Grade 4 science: cooling water");
      } else await page.getByRole("heading", { name: science.title, exact: true }).waitFor();
    }
    await page.goto(`${origin}/`);
    await page.getByRole("button", { name: "Open the complete sample", exact: true }).click();
    await page.getByRole("heading", { name: sample.title, exact: true }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: sample.title, exact: true }).waitFor();
    await page.getByRole("button", { name: /^(New plan|Plan my own lesson)$/ }).last().click();
    await requestScience();

    // Exiting clears the session marker, so refresh and back cannot reinstate
    // sample behavior when a teacher starts another real request.
    assert.notEqual(await page.evaluate(() => sessionStorage.getItem("scaffold-access-code")), "demo");
    await page.reload();
    await requestScience();
    await page.goto(`${origin}/about/`);
    await page.goBack();
    await requestScience();
    await page.goto(`${origin}/planner/`);
    await requestScience();
    await page.goto(`${origin}/planner/`);
    fail = true;
    await requestScience();

    // A sleeping server can take most of a minute to answer. Teachers can
    // type and submit meanwhile, and a failed check leaves the form open.
    fail = false;
    let answer;
    for (const outcome of ["slow", "fail"]) {
      configCheck = outcome === "fail" ? Promise.resolve("fail") : new Promise(resolve => { answer = resolve; });
      await page.goto(`${origin}/planner/`);
      await page.getByTestId("input-notes").waitFor();
      assert.ok(await page.getByTestId("input-notes").isEnabled(), `form stays open when the server check is: ${outcome}`);
      await requestScience();
      answer("ok");
    }

    // A pause that arrives after typing starts stops submission, not editing.
    available = false;
    configCheck = new Promise(resolve => { answer = resolve; });
    await page.goto(`${origin}/planner/`);
    await page.getByTestId("input-notes").fill("A fictional draft already under way.");
    answer("ok");
    await page.getByText("Live planning is temporarily unavailable. You can still explore the sample.", { exact: true }).waitFor();
    assert.ok(await page.getByTestId("input-notes").isEnabled(), "a draft already started stays editable");
    assert.equal(await page.getByTestId("input-notes").inputValue(), "A fictional draft already under way.");
    assert.ok(await page.getByTestId("button-generate").isDisabled());
    configCheck = null;

    // A known pause is announced before the form can accept a draft.
    available = false;
    await page.reload();
    await page.getByText("Live planning is temporarily unavailable. You can still explore the sample.", { exact: true }).waitFor();
    assert.ok(await page.getByTestId("input-notes").isDisabled());
    assert.equal(await page.getByTestId("section-results").count(), 0);
    await page.goto(`${origin}/`);
    await page.getByRole("button", { name: "Open the complete sample", exact: true }).click();
    await page.getByRole("button", { name: "Plan my own lesson", exact: true }).first().click();
    await page.getByText("Live planning is temporarily unavailable. You can still explore the sample.", { exact: true }).waitFor();
    assert.ok(await page.getByTestId("input-notes").isDisabled());
    console.log("PASS: sample exit, direct entry, refresh/back, own science request, failed-request draft retention, slow or failed server checks, and known pauses");
  } finally { await context.close(); }
}
