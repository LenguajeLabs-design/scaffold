import assert from "node:assert/strict";
import { createRequire } from "node:module";
import axe from "axe-core";
import { createFakeShareApi } from "./fake-share-api.mjs";

export async function runTeachingFrameChecks({ browser, origin, sample }) {
  const { build } = createRequire(new URL("../artifacts/api-server/package.json", import.meta.url))("esbuild");
  const built = await build({ entryPoints: ["artifacts/speak-your-lesson/src/lib/lesson-check-in.ts"], bundle: true, platform: "node", format: "esm", write: false });
  const { nextStudentMaterials } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
  const claim = "My claim is ____.";
  const evidence = "This supports my claim because ____.";
  const legacy = {
    ...sample, title: "Explaining evidence in an argument",
    integratedUnitGoal: "Explain how evidence supports a claim in an argument.",
    contentObjective: "Explain how evidence supports a claim in a Grade 5 argument.",
    languageObjective: "Connect chosen evidence to a claim using because.",
    scaffoldSummary: "Invite partners to explain how their evidence supports their own claim.",
    instructionalReasoning: undefined,
    keyVocabulary: ["claim", "evidence", "supports", "because"],
    scaffoldPlan: "Invite partners to explain how their evidence supports their own claim.",
    sentenceFrames: [claim, evidence],
  };
  assert.deepEqual(nextStudentMaterials(legacy, "increase").frames, [], "an unlinked frame must not be chosen from list order or length");
  assert.equal(nextStudentMaterials(legacy, "increase").needsFrameChoice, true);
  assert.equal(nextStudentMaterials({ ...legacy, sentenceFrames: [...legacy.sentenceFrames].reverse() }, "increase").needsFrameChoice, true);
  for (const sentenceFrames of [[claim, evidence], [evidence, claim]]) {
    const linked = { ...legacy, sentenceFrames, teachingMoveFrame: evidence };
    assert.deepEqual(nextStudentMaterials(linked, "increase").frames, [evidence], "explicit link survives reordering");
  }
  const variant = evidence.replace(/\.$/, "!");
  for (const sentenceFrames of [[evidence, variant], [variant, evidence]]) {
    assert.equal(nextStudentMaterials({ ...legacy, scaffoldPlan: `Use ${evidence}`, sentenceFrames }, "increase").needsFrameChoice, true, "equally matching variants require a choice instead of using the last one");
  }
  const longFrame = `This evidence supports my claim because ____ ${"and explains ____ ".repeat(10)}.`;
  assert.deepEqual(nextStudentMaterials({ ...legacy, sentenceFrames: [claim, longFrame], teachingMoveFrame: longFrame }, "increase").frames, [longFrame], "length cannot displace the target frame");
  assert.equal(nextStudentMaterials({ ...legacy, teachingMoveFrame: "Removed frame ____." }, "increase").needsFrameChoice, true);
  assert.deepEqual(nextStudentMaterials({ ...legacy, scaffoldPlan: `Rehearse with: ${evidence}` }, "increase").frames, [evidence], "one confident legacy quotation is usable");
  assert.equal(nextStudentMaterials({ ...legacy, scaffoldPlan: `${claim} ${evidence}` }, "increase").needsFrameChoice, true, "multiple quoted frames require a choice");

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const shares = createFakeShareApi();
  await context.addInitScript(plan => {
    localStorage.setItem("scaffold-onboarding-seen-v1", "true");
    if (!localStorage.getItem("scaffold-lesson-library")) localStorage.setItem("scaffold-lesson-library", JSON.stringify([{ id: "fictional-argument", savedAt: "2026-12-01T00:00:00Z", title: plan.title, gradeLevel: "Grade 5", languageSupportLevel: "4", topic: "Explaining evidence", lesson: plan }]));
    window.print = () => { window.__printed = true; };
  }, legacy);
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (await shares.handle(route, url)) return;
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { requireAccessCode: false } });
    return url.origin === origin ? route.continue() : route.abort();
  });
  let page;
  try {
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    async function openPlan() {
      await page.goto(`${origin}/planner/`);
      await page.getByTestId("button-open-recent-plans").click();
      await page.getByRole("dialog").getByRole("button", { name: new RegExp(legacy.title) }).click();
      await page.locator("#plan-check-in > summary").click();
    }
    await openPlan();
    await page.getByRole("radio", { name: "Copied the frame or model without their own idea", exact: true }).check();
    const previewButton = page.getByRole("button", { name: "Save choice and preview student page", exact: true });
    assert.ok(await previewButton.isDisabled(), "teacher must choose before the preview");
    const picker = page.getByRole("group", { name: "Which frame supports this teaching move?", exact: true });
    assert.ok((await picker.innerText()).includes(legacy.scaffoldPlan));
    await page.setViewportSize({ width: 320, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "picker fits a narrow phone with enlarged text");
    await page.addScriptTag({ content: axe.source });
    assert.deepEqual(await page.evaluate(async () => (await window.axe.run(document)).violations.filter(v => ["serious", "critical"].includes(v.impact)).map(v => v.id)), [], "frame picker accessibility");
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await page.setViewportSize({ width: 390, height: 844 });
    await picker.getByRole("radio", { name: evidence, exact: true }).focus();
    await page.keyboard.press("Space");
    await previewButton.click();
    const preview = page.getByRole("dialog").locator(".check-in-preview");
    assert.deepEqual(await preview.locator(".student-print-frames li").allTextContents(), [evidence]);
    await page.getByRole("button", { name: "Print next student page", exact: true }).click();
    await page.waitForFunction(() => window.__printed);
    assert.equal(await page.locator(".student-print .student-print-frames li").first().innerText(), evidence);
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await page.evaluate(() => {
      const plans = JSON.parse(localStorage.getItem("scaffold-lesson-library"));
      plans[0].lesson.sentenceFrames.reverse();
      localStorage.setItem("scaffold-lesson-library", JSON.stringify(plans));
    });
    await openPlan();
    await previewButton.click();
    assert.deepEqual(await preview.locator(".student-print-frames li").allTextContents(), [evidence], "saved choice survives refresh and reordering");
    await page.keyboard.press("Escape");
    await page.getByTestId("section-results").getByRole("heading", { name: legacy.title, exact: true }).focus();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
    const url = await page.getByRole("textbox", { name: "Share link", exact: true }).inputValue();
    await page.goto(url);
    await page.getByRole("button", { name: "Save my copy", exact: true }).click();
    await page.locator("#plan-check-in > summary").click();
    await page.getByRole("radio", { name: "Copied the frame or model without their own idea", exact: true }).check();
    await previewButton.click();
    assert.deepEqual(await preview.locator(".student-print-frames li").allTextContents(), [evidence], "the explicit link survives sharing");
    console.log("PASS: target-frame links, no order/length guesses, legacy picker before preview, saved/reordered/share/print consistency");
  } catch (error) {
    await page?.screenshot({ path: "test-results/teaching-frame-failure.png", fullPage: true });
    throw error;
  } finally { await context.close(); }
}
