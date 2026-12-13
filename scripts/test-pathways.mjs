// Mocked browser regression: repository-template data only, no live generation.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import axe from "axe-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "artifacts/speak-your-lesson/dist/public");
const output = path.join(root, "test-results/pathways");
await mkdir(output, { recursive: true });
assert.ok(
  await stat(path.join(publicDir, "pathway-preview/index.html")).catch(
    () => null,
  ),
  "Build with VITE_PATHWAY_PREVIEW=true before this test",
);
assert.ok(
  !(await readFile(path.join(publicDir, "sitemap.xml"), "utf8")).includes(
    "pathway-preview",
  ),
);
const sample = JSON.parse(
  await readFile(
    path.join(root, "artifacts/api-server/fixtures/pathway-template.json"),
    "utf8",
  ),
);
const account = {
  id: "fictional-account",
  email: "teacher@example.com",
  marketingOptIn: false,
};
let remote = [],
  failSave = false,
  failDelete = false,
  holdSave = null,
  releaseSave;
const requests = [],
  contexts = [],
  errors = [];
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let file = path.resolve(publicDir, "." + decodeURIComponent(url.pathname));
  if (file !== publicDir && !file.startsWith(publicDir + path.sep)) {
    res.writeHead(404).end();
    return;
  }
  if ((await stat(file).catch(() => null))?.isDirectory())
    file = path.join(file, "index.html");
  const data = await readFile(file).catch(() => null);
  res.writeHead(data ? 200 : 404, {
    "Content-Type": mime[path.extname(file)] ?? "application/octet-stream",
  });
  res.end(data ?? "Not found");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
async function contextFor(seed = []) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  });
  contexts.push(context);
  await context.addInitScript(
    ({ seed }) => {
      localStorage.setItem("scaffold-onboarding-seen-v1", "true");
      if (!localStorage.getItem("scaffold-pathway-library"))
        localStorage.setItem("scaffold-pathway-library", JSON.stringify(seed));
      window.google = {
        accounts: {
          id: {
            initialize(options) {
              window.__googleOptions = options;
            },
            renderButton(element, options) {
              const b = document.createElement("button");
              b.textContent = "Continue with Google";
              b.onclick = () =>
                window.__googleOptions.callback({
                  credential: `fictional.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.test`,
                  state: options.state,
                });
              element.appendChild(b);
            },
          },
        },
      };
    },
    { seed },
  );
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (!url.pathname.startsWith("/api/"))
      return url.origin === origin ? route.continue() : route.abort();
    const body = req.postDataJSON();
    requests.push({ path: url.pathname, method: req.method(), body });
    if (url.pathname === "/api/access/config")
      return route.fulfill({
        json: {
          requireAccessCode: false,
          googleClientId: "fictional.apps.googleusercontent.com",
        },
      });
    if (url.pathname === "/api/account/units" && req.method() === "GET")
      return route.fulfill({ json: { account, units: remote } });
    if (url.pathname === "/api/account/units" && req.method() === "POST") {
      if (holdSave) {
        const pending = holdSave;
        holdSave = null;
        await pending;
      }
      if (failSave)
        return route.fulfill({
          status: 503,
          json: { error: "Account unavailable. Try again." },
        });
      const unit = {
        id: body.pathway.id,
        title: body.pathway.title,
        gradeLevel: body.pathway.gradeLevel,
        savedAt: new Date().toISOString(),
        pathway: body.pathway,
      };
      remote = [unit, ...remote.filter((u) => u.id !== unit.id)];
      return route.fulfill({ json: { account, unit } });
    }
    if (
      url.pathname.startsWith("/api/account/units/") &&
      req.method() === "DELETE"
    ) {
      if (failDelete)
        return route.fulfill({ status: 503, json: { error: "Try again." } });
      remote = remote.filter((u) => u.id !== url.pathname.split("/").at(-1));
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === "/api/account/lessons") {
      if (req.method() === "DELETE") {
        remote = [];
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { account, lessons: [] } });
    }
    if (url.pathname === "/api/events") return route.fulfill({ status: 204 });
    errors.push("Unexpected API request: " + url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
async function signIn(page) {
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("button", { name: "Continue with Google", exact: true })
    .click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
}
async function audit(page, label) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () =>
    (await window.axe.run(document)).violations.filter(
      (v) =>
        ["serious", "critical"].includes(v.impact) || v.id === "heading-order",
    ),
  );
  assert.deepEqual(
    violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    [],
    label,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    label + " has no horizontal scroll",
  );
}
const stored = (page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("scaffold-pathway-library")),
  );
async function openSaved(page, title = sample.title) {
  if (!(await page.locator(".pathway-library").evaluate((el) => el.open)))
    await page.locator(".pathway-library summary").click();
  await page
    .locator(".pathway-library")
    .getByRole("button", { name: new RegExp(title) })
    .click();
}
const save = (page) =>
  page
    .getByRole("button", { name: "Save pathway", exact: true })
    .first()
    .click();
try {
  browser = await chromium.launch({ headless: true });
  const page = await contextFor();
  await page.goto(origin + "/pathway-preview/");
  assert.equal(
    await page.locator('meta[name="robots"]').getAttribute("content"),
    "noindex, follow",
  );
  assert.equal(
    await page
      .locator("nav")
      .getByRole("link", { name: /pathway|unit/i })
      .count(),
    0,
  );
  await audit(page, "setup");
  await page
    .getByLabel("Unit title", { exact: true })
    .fill("Fictional practice unit");
  await page
    .getByLabel("What will students learn?", { exact: true })
    .fill("Discuss reasons and evidence. Student Mira needs a frame.");
  await page
    .getByLabel("Final task", { exact: true })
    .fill("Present an argument.");
  await page.getByRole("button", { name: "Build my pathway" }).press("Enter");
  assert.equal((await stored(page)).length, 0, "setup does not save");
  await page
    .getByRole("button", { name: "Remove Mira from Unit summary" })
    .click();
  await page
    .getByLabel("Kind of text", { exact: true })
    .selectOption("one position");
  await page.getByRole("checkbox", { name: "argue", exact: true }).check();
  await page
    .getByRole("button", { name: "Add core word", exact: true })
    .click();
  await page.getByLabel("Core word 1", { exact: true }).fill("claim");
  await page
    .getByLabel("Introduce word 1 at", { exact: true })
    .selectOption("explore");
  await page.getByRole("button", { name: "Add topic", exact: true }).click();
  await page
    .getByLabel("Topic 1 title", { exact: true })
    .fill("Fictional practice topic");
  await page
    .getByLabel("Topic 1 words (one per line, up to 8)", { exact: true })
    .fill("reason\nevidence");
  await page
    .getByRole("group", { name: "Topic 1 weeks", exact: true })
    .getByRole("checkbox", { name: "3", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Add third routine", exact: true })
    .click();
  await page
    .getByLabel("Why routine 3 helps", { exact: true })
    .fill("Connect ideas using because, but and so.");
  await page
    .getByLabel("Build the field · language focus", { exact: true })
    .fill("State a position.");
  await save(page);
  await page
    .getByRole("status")
    .filter({ hasText: "Saved in this browser" })
    .waitFor();
  assert.ok(!(await stored(page))[0].pathway.overview.includes("Mira"));
  const savedInput = (await stored(page))[0].pathway;
  assert.equal(savedInput.genre.subtype, "one position");
  assert.deepEqual(savedInput.wordBank, [
    { word: "claim", introducedAt: "explore" },
  ]);
  assert.deepEqual(savedInput.topics[0], {
    title: "Fictional practice topic",
    weeks: [3],
    words: ["reason", "evidence"],
  });
  assert.equal(savedInput.routines.length, 3);
  await page.reload();
  await openSaved(page, "Fictional practice unit");
  assert.equal(
    await page.getByLabel("Final task", { exact: true }).inputValue(),
    "Present an argument.",
  );
  await page.getByLabel("Sustained language objective").fill("An unsaved edit");
  await page.getByRole("button", { name: "New pathway", exact: true }).click();
  await page.getByRole("button", { name: "Keep editing", exact: true }).click();
  assert.equal(
    await page.getByLabel("Sustained language objective").inputValue(),
    "An unsaved edit",
  );
  await save(page);
  await signIn(page);
  await page.getByRole("button", { name: "Sign out", exact: true }).waitFor();
  assert.equal(remote.length, 0, "sign-in does not upload browser pathways");
  failSave = true;
  await save(page);
  await page
    .getByRole("alert")
    .filter({ hasText: "A browser copy is saved" })
    .waitFor();
  assert.equal((await stored(page)).length, 1);
  assert.equal(remote.length, 0);
  failSave = false;
  await save(page);
  await page
    .getByRole("status")
    .filter({ hasText: "Saved in this browser and to your account" })
    .waitFor();
  assert.equal(remote.length, 1);
  const remotePage = await contextFor();
  await remotePage.goto(origin + "/pathway-preview/");
  await signIn(remotePage);
  await remotePage
    .locator(".pathway-library button")
    .filter({ hasText: "Fictional practice unit" })
    .waitFor();
  await remotePage
    .locator(".pathway-library button")
    .filter({ hasText: "Fictional practice unit" })
    .click();
  assert.equal(
    await remotePage.getByLabel("Sustained language objective").inputValue(),
    "An unsaved edit",
  );
  failDelete = true;
  await remotePage.getByRole("button", { name: "Delete", exact: true }).click();
  await remotePage
    .getByRole("button", { name: "Delete pathway", exact: true })
    .click();
  await remotePage.getByRole("alertdialog").getByRole("alert").waitFor();
  assert.equal(remote.length, 1);
  failDelete = false;
  await remotePage
    .getByRole("button", { name: "Delete pathway", exact: true })
    .click();
  await remotePage
    .getByRole("status")
    .filter({ hasText: "Pathway deleted" })
    .waitFor();
  assert.equal(remote.length, 0);
  // Use the already committed template for full editing, print and responsive QA.
  const seed = {
    id: sample.id,
    title: sample.title,
    gradeLevel: sample.gradeLevel,
    savedAt: new Date().toISOString(),
    pathway: sample,
  };
  const printPage = await contextFor([seed]);
  await printPage.goto(origin + "/pathway-preview/");
  await printPage
    .locator(".pathway-library button")
    .filter({ hasText: sample.title })
    .click();
  await printPage
    .locator("details.pathway-stage")
    .nth(2)
    .locator("summary")
    .click();
  await printPage
    .getByLabel("Construct together · lighter frame")
    .fill("This shows that ___. However, ___.");
  await save(printPage);
  await audit(printPage, "editor desktop");
  await printPage.screenshot({ path: path.join(output, "editor-desktop.png") });
  await printPage.emulateMedia({ media: "print" });
  await audit(printPage, "print");
  await printPage.pdf({
    path: path.join(output, "pathway.pdf"),
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    printBackground: true,
  });
  const pageCount = async (file) =>
    (
      (await readFile(file)).toString("latin1").match(/\/Type\s*\/Page\b/g) ??
      []
    ).length;
  assert.equal(
    await pageCount(path.join(output, "pathway.pdf")),
    1,
    "repository template prints on one page",
  );
  const capacity = {
    ...sample,
    title: "Fictional capacity check",
    wordBank: [
      ...sample.wordBank,
      ...["extra one", "extra two", "extra three"].map((word) => ({
        word,
        introducedAt: "reflect",
      })),
    ],
    topics: sample.topics.map((topic, i) => ({
      ...topic,
      words: Array.from(
        { length: 8 },
        (_, n) => `topic ${i + 1} word ${n + 1}`,
      ),
    })),
  };
  const capacityPage = await contextFor([
    { ...seed, title: capacity.title, pathway: capacity },
  ]);
  await capacityPage.goto(origin + "/pathway-preview/");
  await capacityPage
    .locator(".pathway-library button")
    .filter({ hasText: capacity.title })
    .click();
  await capacityPage.emulateMedia({ media: "print" });
  await capacityPage.pdf({
    path: path.join(output, "pathway-capacity.pdf"),
    preferCSSPageSize: true,
    displayHeaderFooter: false,
    printBackground: true,
  });
  assert.equal(
    await pageCount(path.join(output, "pathway-capacity.pdf")),
    1,
    "20 core words, three topics of eight words and three routines fit one page",
  );
  await printPage.emulateMedia({ media: "screen" });
  await printPage.setViewportSize({ width: 320, height: 900 });
  await audit(printPage, "320px");
  await printPage.screenshot({ path: path.join(output, "editor-mobile.png") });
  await printPage.addStyleTag({ content: "html{font-size:32px !important}" });
  await audit(printPage, "320px / 200% text");
  // A late account save must finish before delete-all and cannot restore it.
  await page.getByLabel("Unit title", { exact: true }).fill("Queued pathway");
  holdSave = new Promise((resolve) => {
    releaseSave = resolve;
  });
  const admitted = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/api/account/units" &&
      request.method() === "POST",
  );
  await save(page);
  await admitted;
  await page.locator("a.pathway-back").click();
  await page
    .getByRole("button", { name: "Delete all saved plans", exact: true })
    .click();
  assert.match(await page.getByRole("alertdialog").textContent(), /pathways/);
  await page
    .getByRole("button", { name: "Delete all plans", exact: true })
    .click();
  releaseSave();
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  assert.equal(remote.length, 0);
  assert.deepEqual(await stored(page), []);
  const blocked = await contextFor();
  await blocked.goto(origin + "/pathway-preview/");
  await blocked.evaluate((seed) => {
    localStorage.setItem("scaffold-pathway-library", JSON.stringify([seed]));
  }, seed);
  await blocked.reload();
  await blocked
    .locator(".pathway-library button")
    .filter({ hasText: sample.title })
    .click();
  await blocked.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("blocked", "SecurityError");
    };
  });
  await save(blocked);
  await blocked.getByRole("alert").waitFor();
  assert.equal(
    await blocked.getByLabel("Unit title", { exact: true }).inputValue(),
    sample.title,
  );
  assert.deepEqual(errors, []);
  assert.ok(
    !requests.some((r) => /generate/.test(r.path)),
    "no generation calls",
  );
  console.log(
    "PASS: setup/edit/save/reload, local privacy removal, no sign-in upload, account retry/cross-device retrieval, deletion retry, queued-save delete-all, blocked storage, keyboard, axe/reflow and one-page template print. No live calls.",
  );
} catch (error) {
  console.error("Browser errors:", errors);
  const page = contexts.at(-1)?.pages()[0];
  if (page) {
    await page
      .screenshot({ path: path.join(output, "failure.png"), fullPage: true })
      .catch(() => {});
    console.error(
      (
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 5000),
    );
  }
  throw error;
} finally {
  releaseSave?.();
  for (const context of contexts) await context.close();
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
