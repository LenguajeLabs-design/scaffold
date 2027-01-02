import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Run against a production bundle built with VITE_ACCESS_GATE_ENABLED=false.
// All API requests are intercepted; no live generation is permitted.
const workspace = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const output = path.join(workspace, "artifacts/speak-your-lesson/dist/public");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let filename = path.resolve(output, `.${decodeURIComponent(url.pathname)}`);
    if (!filename.startsWith(`${output}${path.sep}`)) {
      res.writeHead(404).end();
      return;
    }
    const info = await stat(filename).catch(() => null);
    if (info?.isDirectory()) filename = path.join(filename, "index.html");
    const body = await readFile(filename).catch(() => null);
    res.writeHead(body ? 200 : 404, {
      "Content-Type": `${mime[path.extname(filename)] ?? "application/octet-stream"}; charset=utf-8`,
    });
    res.end(body ?? "Not found");
  } catch {
    res.writeHead(500).end();
  }
});
let browser;
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const generationRequests = [];
  await context.addInitScript(() =>
    localStorage.setItem("scaffold-onboarding-seen-v1", "true"),
  );
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (/\/api\/.*\/generate$/.test(url.pathname)) {
      generationRequests.push(url.pathname);
      return route.fulfill({
        status: 503,
        json: {
          error: "Live generation must stay off in this sample-only build.",
        },
      });
    }
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 204 });
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  for (const refresh of [false, true]) {
    if (refresh) await page.reload();
    else await page.goto(`${origin}/classroom-copilot/`);
    await page
      .getByTestId("input-need")
      .fill("Fictional class needs help explaining equivalent fractions.");
    await page.getByTestId("button-generate").click();
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="section-results"], [role="alert"]'),
    );
    assert.deepEqual(
      generationRequests,
      [],
      "sample-only Copilot must never send a generation request",
    );
    await page.getByText("Sample preview.", { exact: true }).waitFor();
    await page
      .getByTestId("section-results")
      .getByText("Sample", { exact: true })
      .waitFor();
    await page
      .getByText("Shows a prepared example without using AI.", { exact: true })
      .waitFor();
    assert.match(
      await page.getByTestId("section-results").textContent(),
      /character.*action/i,
    );
  }
  await page.goto(`${origin}/planner/`);
  assert.ok(
    await page.getByTestId("input-notes").isDisabled(),
    "sample-only planner keeps live input disabled",
  );
  assert.deepEqual(generationRequests, []);
  console.log(
    "PASS: sample-only Copilot direct entry/reload shows the prepared example without generation requests; planner remains unavailable. No live API calls.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
