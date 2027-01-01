import assert from "node:assert/strict";
import { createFakeShareApi } from "./fake-share-api.mjs";

export async function runTopicPrivacyChecks({ browser, origin, lesson }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const shares = createFakeShareApi();
  const requests = [];
  const marker = "NOTE-MARKER-123";
  let submitted;
  await context.addInitScript(() => localStorage.setItem("scaffold-onboarding-seen-v1", "true"));
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/")) requests.push({ path: url.pathname, body: route.request().postData() });
    if (await shares.handle(route, url)) return;
    if (url.pathname === "/api/access/config") return route.fulfill({ json: { requireAccessCode: false } });
    if (url.pathname === "/api/lesson-plan/generate") {
      submitted = route.request().postDataJSON();
      return route.fulfill({ json: { ...lesson, teacherNotes: marker } });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(`${origin}/planner/`);
    const notes = page.getByTestId("input-notes");
    const focus = page.getByTestId("input-topic");
    await notes.pressSequentially("Students need rehearsal.");
    assert.equal(await focus.inputValue(), "", "typing notes never fills the focus");
    for (const text of [marker, `${marker} edited.`, ""]) {
      await notes.fill(text);
      assert.equal(await focus.inputValue(), "", "pasting, editing and clearing notes never fills the focus");
    }
    await focus.fill("Cooling water");
    await notes.fill(`${marker} Students need partner rehearsal.`);
    assert.equal(await focus.inputValue(), "Cooling water");
    await focus.fill("");
    await page.getByTestId("button-generate").click();
    const results = page.getByTestId("section-results");
    await results.getByRole("heading", { name: lesson.title, exact: true }).waitFor();
    assert.equal(submitted.topic, "Lesson support", "blank focus uses a neutral fallback");

    async function checkExports(expectedTopic) {
      const before = shares.shares.size;
      await results.getByRole("button", { name: "Share", exact: true }).click();
      const dialog = page.getByRole("dialog");
      const topic = dialog.getByLabel("Topic to share", { exact: true });
      await topic.waitFor();
      assert.equal(shares.shares.size, before, "no share before topic confirmation");
      assert.equal(await topic.inputValue(), expectedTopic);
      await topic.fill("Cooling water");
      await dialog.getByRole("button", { name: "Confirm topic and create link", exact: true }).click();
      const link = dialog.getByRole("textbox", { name: "Share link", exact: true });
      await link.waitFor();
      const shared = [...shares.shares.values()].at(-1).plan;
      assert.equal(shared.topic, "Cooling water");
      assert.ok(!JSON.stringify(shared).includes(marker), "notes excluded from entire share payload");
      const shareUrl = await link.inputValue();
      await page.keyboard.press("Escape");
      await page.getByTestId("mentor-text-link").getByRole("button", { name: /Write a model text in LinguaFlow/ }).click();
      const mentorTopic = page.getByRole("dialog").getByLabel("Topic for LinguaFlow", { exact: true });
      assert.equal(await mentorTopic.inputValue(), expectedTopic);
      await mentorTopic.fill("Cooling water");
      const href = await page.getByRole("dialog").getByRole("link", { name: "Open LinguaFlow", exact: true }).getAttribute("href");
      assert.equal(new URL(href).searchParams.get("topic"), "Cooling water");
      assert.ok(!decodeURIComponent(href).includes(marker));
      await page.keyboard.press("Escape");
      return shareUrl;
    }
    const shareUrl = await checkExports("Lesson support");
    await page.goto(shareUrl);
    await results.getByRole("heading", { name: lesson.title, exact: true }).waitFor();
    assert.equal(await results.getByRole("button", { name: "Save my copy", exact: true }).isVisible(), true);

    // Older plans may have auto-filled their topic. They still open, but each
    // export asks for review before any topic is sent outside the planner.
    const oldPlan = { lesson: { ...lesson, teacherNotes: marker }, gradeLevel: "Grade 4", languageSupportLevel: "4", topic: marker };
    await page.evaluate(plan => localStorage.setItem("scaffold-lesson-library", JSON.stringify([{ ...plan, id: "old-fictional", savedAt: "2026-11-01T00:00:00Z", title: plan.lesson.title }])), oldPlan);
    await page.goto(`${origin}/planner/`);
    await page.getByTestId("button-open-recent-plans").click();
    await page.getByRole("dialog").getByRole("button", { name: new RegExp(lesson.title) }).first().click();
    await checkExports(marker);
    const encoded = `u.${Buffer.from(JSON.stringify({ version: 1, plan: oldPlan })).toString("base64url")}`;
    await page.goto(`${origin}/planner/?share=${encoded}`);
    await results.getByRole("heading", { name: lesson.title, exact: true }).waitFor();
    await checkExports(marker);
    assert.ok(!JSON.stringify(requests.filter(r => /events|analytics/.test(r.path))).includes(marker));
    console.log("PASS: note/topic isolation, neutral fallback, exact topic review for new and legacy exports, notes excluded from shares and LinguaFlow URLs");
  } finally { await context.close(); }
}
