import assert from "node:assert/strict";
import axe from "axe-core";
import { mkdir } from "node:fs/promises";

export async function runPrivacyChecks(browser, { origin, sample }) {
  const id = "33333333-3333-4333-8333-333333333333";
  const secondId = "44444444-4444-4444-8444-444444444444";
  const account = { id: "fictional-hashed-account", email: "teacher@example.com", marketingOptIn: false };
  const entry = { id, savedAt: "2026-12-08T01:00:00Z", title: sample.title, gradeLevel: "Grade 4", languageSupportLevel: "4", topic: "Character actions", lesson: sample, planSettings: { checkIn: { choice: "hold", date: "2026-12-08" }, lessonTimings: { lessonLength: 40, stepMinutes: { mainActivity: 30 } } } };
  let remote = [entry, { ...entry, id: secondId, title: "Second fictional plan", lesson: { ...sample, title: "Second fictional plan" } }];
  let failDelete = false, saveGate, releaseSave;
  const requests = [], contexts = [], errors = [];
  async function contextFor(seed = []) {
    const context = await browser.newContext({ viewport: { width: 390, height: 1000 }, reducedMotion: "reduce" });
    contexts.push(context);
    await context.addInitScript(({ seed }) => {
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      if (!localStorage.getItem("scaffold-lesson-library")) localStorage.setItem("scaffold-lesson-library", JSON.stringify(seed));
      window.google = { accounts: { id: {
        initialize(options) { window.__googleOptions = options; },
        renderButton(element, options) {
          const button = document.createElement("button"); button.textContent = "Continue with Google";
          button.onclick = () => window.__googleOptions.callback({ credential: `fictional.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.test`, state: options.state });
          element.appendChild(button);
        },
      } } };
    }, { seed });
    await context.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (!url.pathname.startsWith("/api/")) return url.origin === origin ? route.continue() : route.abort();
      const body = request.postDataJSON();
      requests.push({ path: url.pathname, method: request.method(), body });
      if (url.pathname === "/api/access/config") return route.fulfill({ json: { requireAccessCode: false, googleClientId: "fictional.apps.googleusercontent.com" } });
      if (url.pathname.startsWith("/api/account/lessons")) {
        if (request.method() === "DELETE") {
          if (failDelete) return route.fulfill({ status: 503, json: { error: "Account unavailable. Try again." } });
          const deletedId = url.pathname.split("/")[4];
          remote = deletedId ? remote.filter(item => item.id !== deletedId) : [];
          return route.fulfill({ status: 204 });
        }
        if (request.method() === "POST") {
          if (saveGate) { const gate = saveGate; saveGate = undefined; await gate; }
          const lesson = { ...body, savedAt: new Date().toISOString() };
          remote = [lesson, ...remote.filter(item => item.id !== lesson.id)];
          return route.fulfill({ json: { account, lesson } });
        }
        return route.fulfill({ json: { account, lessons: remote } });
      }
      if (url.pathname === "/api/account" && request.method() === "DELETE") {
        if (failDelete) return route.fulfill({ status: 503, json: { error: "Account unavailable. Try again." } });
        remote = [];
        return route.fulfill({ status: 204 });
      }
      if (url.pathname === "/api/lesson-plan/generate") return route.fulfill({ json: sample });
      return route.fulfill({ status: 204 });
    });
    const page = await context.newPage(); page.setDefaultTimeout(15000); page.on("pageerror", error => errors.push(error.message));
    return page;
  }
  async function audit(page) {
    await page.addScriptTag({ content: axe.source });
    const violations = await page.evaluate(async () => (await window.axe.run(document)).violations.filter(item => ["serious", "critical"].includes(item.impact) || item.id === "heading-order"));
    assert.deepEqual(violations, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  }
  async function signIn(page) {
    await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
    await page.getByRole("button", { name: "Continue with Google", exact: true }).press("Enter");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.getByTestId("button-open-recent-plans").waitFor();
  }
  async function open(page, title = sample.title) {
    await page.getByTestId("button-open-recent-plans").press("Enter");
    await page.getByRole("dialog").getByRole("button", { name: new RegExp(title) }).press("Enter");
  }
  async function deleteOne(page) {
    await page.getByRole("button", { name: `More options for ${sample.title}`, exact: true }).press("Enter");
    await page.getByRole("menuitem", { name: "Delete", exact: true }).press("Enter");
    await page.getByRole("alertdialog").waitFor();
  }
  const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem("scaffold-lesson-library")));
  try {
    await mkdir("test-results/privacy", { recursive: true });
    // The policies are one step away from the front door, sign-in and the request form.
    const visitor = await contextFor();
    await visitor.goto(origin + "/");
    await visitor.getByRole("contentinfo").getByRole("link", { name: "Disclaimer", exact: true }).waitFor();
    for (const [name, id] of [["Terms", "terms"], ["Privacy", "privacy"]]) {
      await visitor.goto(origin + "/");
      await visitor.getByRole("contentinfo").getByRole("link", { name, exact: true }).press("Enter");
      await visitor.waitForURL(origin + "/about/#" + id);
      await visitor.waitForFunction(section => {
        const box = document.getElementById(section)?.getBoundingClientRect();
        return box && box.top >= -5 && box.top < innerHeight / 2;
      }, id);
    }
    // The same links in the planner's footer, including from the page itself.
    await visitor.goto(origin + "/planner/");
    for (const [name, id] of [["Privacy", "privacy"], ["Terms", "terms"]]) {
      await visitor.getByRole("contentinfo").getByRole("link", { name, exact: true }).press("Enter");
      await visitor.waitForFunction(section => {
        const box = document.getElementById(section)?.getBoundingClientRect();
        return box && box.top >= -5 && box.top < innerHeight / 2;
      }, id);
    }
    await visitor.goto(origin + "/planner/");
    await visitor.getByTestId("input-notes").fill("Students can find evidence.");
    const policyTab = visitor.waitForEvent("popup");
    await visitor.getByRole("link", { name: /^Privacy policy/ }).first().press("Enter");
    await (await policyTab).getByRole("heading", { name: "Privacy policy", exact: true }).waitFor();
    assert.equal(await visitor.getByTestId("input-notes").inputValue(), "Students can find evidence.", "reading the policy keeps an unsaved request");
    await visitor.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
    await visitor.getByRole("dialog").getByRole("link", { name: /^Terms/ }).waitFor();
    await audit(visitor);

    const formPage = await contextFor();
    await formPage.goto(origin + "/planner/");
    // Fictional names: broaden observations only, never pasted story text.
    for (const [testId, label] of [
      ["input-notes", "Classroom notes"],
      ["input-learner-speaking", "Speaking"],
      ["input-learner-reading", "Reading"],
      ["input-learner-writing", "Writing"],
    ]) {
      const field = formPage.getByTestId(testId);
      await field.fill("Ahmed can retell but stops when writing");
      await formPage.getByRole("button", { name: `Remove Ahmed from ${label}`, exact: true }).waitFor();
      await field.fill("Maria and Li need the frame");
      for (const name of ["Maria", "Li"]) await formPage.getByRole("button", { name: `Remove ${name} from ${label}`, exact: true }).waitFor();
      await field.fill("Students can explain");
      assert.equal(await formPage.getByTestId("personal-details-review").count(), 0);
      await field.fill("Speaks Arabic and English at home");
      assert.equal(await formPage.getByTestId("personal-details-review").count(), 0, `${label}: language names are not personal-name suggestions`);
      await field.fill("");
    }
    await formPage.getByTestId("input-source-material").fill("Cinderello helps his brothers. Ahmed can retell. Maria and Li need the frame.");
    assert.equal(await formPage.getByTestId("personal-details-review").count(), 0, "pasted lesson characters never use the broader observation heuristics");
    await formPage.getByTestId("input-notes").fill("Student Mira can find evidence but needs help explaining it.");
    await formPage.getByTestId("input-learner-speaking").fill("Pupil Niko can rehearse with a partner.");
    await formPage.getByTestId("input-learner-reading").fill("Contact fictional@example.com about the reading task.");
    await formPage.getByTestId("input-learner-writing").fill("Student ID: AB12345. Call +1 (202) 555-0148.");
    await formPage.getByTestId("input-source-material").fill("Students read about Charlotte in Charlotte's Web by E. B. White. Student Luma reads aloud.");
    const review = formPage.getByTestId("personal-details-review");
    await review.getByRole("button", { name: "Remove Mira from Classroom notes", exact: true }).press("Enter");
    await review.getByRole("button", { name: "Remove Niko from Speaking", exact: true }).press("Enter");
    await review.getByRole("button", { name: "Remove Luma from Pasted lesson", exact: true }).press("Enter");
    await review.getByRole("button", { name: "Keep fictional@example.com in Reading", exact: true }).press("Enter");
    assert.equal(await review.getByRole("button", { name: /Charlotte|White/ }).count(), 0);
    for (const width of [320, 390, 1440]) {
      await formPage.setViewportSize({ width, height: 1000 });
      await audit(formPage);
    }
    await formPage.setViewportSize({ width: 320, height: 1000 });
    await formPage.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await audit(formPage);
    await formPage.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await formPage.setViewportSize({ width: 390, height: 1000 });
    await review.scrollIntoViewIfNeeded();
    await formPage.screenshot({ path: "test-results/privacy/personal-details.png" });
    assert.equal(requests.some(item => JSON.stringify(item.body).includes("fictional@example.com")), false, "suggestions never leave the browser during review");
    const generated = formPage.waitForRequest(request => request.url().endsWith("/api/lesson-plan/generate"));
    await formPage.getByTestId("button-generate").press("Enter");
    const submitted = (await generated).postDataJSON();
    assert.ok(!JSON.stringify(submitted).match(/Mira|Niko|Luma/), "removed names are absent, including any auto-derived topic");
    assert.ok(submitted.learnerContext.reading.includes("fictional@example.com"), "Keep preserves teacher text");
    assert.ok(submitted.learnerContext.writing.includes("AB12345"), "unresolved suggestions never block creation");
    assert.ok(!requests.filter(item => item.path === "/api/events").some(item => JSON.stringify(item.body).match(/AB12345|fictional@example|Mira|Luma|Niko/)));

    const first = await contextFor(), second = await contextFor();
    for (const page of [first, second]) { await page.goto(origin + "/planner/"); await signIn(page); await open(page); }
    await deleteOne(first);
    assert.ok((await first.getByRole("alertdialog").innerText()).includes("check-ins and lesson timings"));
    await audit(first);
    await first.screenshot({ path: "test-results/privacy/delete-confirmation.png" });
    await first.getByRole("button", { name: "Keep lesson", exact: true }).press("Enter");
    assert.equal(remote.length, 2, "cancel is non-destructive");
    await deleteOne(first); failDelete = true;
    await first.getByRole("button", { name: "Delete lesson", exact: true }).press("Enter");
    await first.getByRole("alert").filter({ hasText: "Account unavailable" }).waitFor();
    assert.equal((await stored(first)).length, 2, "a failed account deletion keeps the local plans for retry");
    failDelete = false;
    await first.getByRole("button", { name: "Keep lesson", exact: true }).press("Enter");
    saveGate = new Promise(resolve => { releaseSave = resolve; });
    const pendingSave = first.waitForRequest(request => request.url().endsWith("/api/account/lessons") && request.method() === "POST");
    const length = first.getByRole("spinbutton", { name: /Lesson length/ });
    await length.fill("50"); await length.press("Tab"); await pendingSave;
    await length.fill("55"); await length.press("Tab");
    await deleteOne(first);
    await first.getByRole("button", { name: "Delete lesson", exact: true }).press("Enter");
    releaseSave();
    await first.getByRole("alertdialog").waitFor({ state: "hidden" });
    assert.equal(remote.some(item => item.id === id), false);
    assert.equal((await stored(first)).some(item => item.id === id), false);
    await second.reload(); await signIn(second);
    assert.equal((await stored(second)).some(item => item.id === id), false, "account refresh removes the other browser's stale account copy");
    await first.getByRole("button", { name: "Delete all saved plans", exact: true }).press("Enter");
    await first.getByRole("button", { name: "Delete all plans", exact: true }).press("Enter");
    await first.getByRole("alertdialog").waitFor({ state: "hidden" });
    assert.deepEqual(remote, []); assert.deepEqual(await stored(first), []);
    await first.reload(); await second.reload();
    await second.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
    await second.getByRole("button", { name: "Continue with Google", exact: true }).press("Enter");
    await second.getByRole("dialog").waitFor({ state: "hidden" });
    await second.waitForFunction(() => JSON.parse(localStorage.getItem("scaffold-lesson-library")).length === 0);
    assert.deepEqual(await stored(first), []); assert.deepEqual(await stored(second), []);

    // Whole-account deletion: offered only when signed in, retryable, and it clears this browser.
    remote = [entry];
    const leaving = await contextFor();
    await leaving.goto(origin + "/planner/");
    const deleteButton = leaving.getByRole("contentinfo").getByRole("button", { name: "Delete my account", exact: true });
    await leaving.getByRole("contentinfo").waitFor();
    assert.equal(await deleteButton.count(), 0, "guests have no account to delete");
    await signIn(leaving);
    await leaving.evaluate(() => { localStorage.setItem("scaffold-copilot-sessions", "[]"); localStorage.setItem("scaffold-planner-languages-v1", "{}"); });
    await deleteButton.press("Enter");
    const confirmation = leaving.getByRole("alertdialog");
    assert.ok((await confirmation.innerText()).includes(account.email));
    await audit(leaving);
    await leaving.setViewportSize({ width: 320, height: 700 }); await audit(leaving);
    await leaving.screenshot({ path: "test-results/privacy/delete-account.png" });
    await confirmation.getByRole("button", { name: "Keep my account", exact: true }).press("Enter");
    assert.equal(remote.length, 1, "cancel is non-destructive");
    failDelete = true;
    await deleteButton.press("Enter");
    await confirmation.getByRole("button", { name: "Delete my account", exact: true }).press("Enter");
    await confirmation.getByRole("alert").filter({ hasText: "Account unavailable" }).waitFor();
    assert.equal((await stored(leaving)).length, 1, "a failed deletion keeps local plans");
    failDelete = false;
    await confirmation.getByRole("button", { name: "Delete my account", exact: true }).press("Enter");
    await leaving.waitForURL(origin + "/");
    assert.deepEqual(remote, []);
    assert.deepEqual(await leaving.evaluate(() => ["scaffold-lesson-library", "scaffold-pathway-library", "scaffold-copilot-sessions"].map(key => JSON.parse(localStorage.getItem(key) ?? "[]").length)), [0, 0, 0]);
    assert.equal(await leaving.evaluate(() => localStorage.getItem("scaffold-planner-languages-v1")), "{}", "display choices stay");
    await leaving.goto(origin + "/planner/");
    await leaving.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS: browser-only review of all five input fields, remove/keep/optional generation, privacy-safe analytics; confirmed account/browser one/all deletion, whole-account deletion, failure/retry, two-browser refresh and accessibility.");
  } finally { await Promise.all(contexts.map(context => context.close())); }
}
