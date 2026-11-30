import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "../..");
const takeDirectory = path.join(
  projectDirectory,
  "deliverables/scaffold-product-demo/playwright-take",
);
const outputVideo = path.join(takeDirectory, "final.webm");
const outputManifest = path.join(takeDirectory, "final.json");
const appUrl = process.env.DEMO_URL ?? "https://scaffolded.app/";

await mkdir(takeDirectory, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  recordVideo: { dir: takeDirectory, size: { width: 1920, height: 1080 } },
});
const page = await context.newPage();
const video = page.video();
const startedAt = Date.now();
const segments = [];

async function pause(milliseconds) {
  await page.waitForTimeout(milliseconds);
}

async function showCursor(locator) {
  const box = await locator.boundingBox();
  if (!box) return;
  await page.evaluate(({ x, y }) => {
    let cursor = document.getElementById("scaffold-demo-cursor");
    if (!cursor) {
      cursor = document.createElement("div");
      cursor.id = "scaffold-demo-cursor";
      cursor.setAttribute("aria-hidden", "true");
      cursor.style.cssText = "position:fixed;z-index:2147483647;width:18px;height:18px;border:3px solid white;border-radius:50%;background:rgba(0,113,227,.75);box-shadow:0 2px 12px rgba(0,0,0,.35);pointer-events:none;transition:transform 420ms cubic-bezier(.2,.8,.2,1),opacity 160ms;transform:translate(-40px,-40px);";
      document.body.append(cursor);
    }
    cursor.style.opacity = "1";
    cursor.style.transform = `translate(${x - 9}px, ${y - 9}px)`;
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await pause(650);
}

async function clickWithCursor(locator) {
  await showCursor(locator);
  await page.evaluate(() => {
    const cursor = document.getElementById("scaffold-demo-cursor");
    if (cursor) cursor.style.transform += " scale(.72)";
  });
  await pause(180);
  await locator.click();
  await page.evaluate(() => {
    const cursor = document.getElementById("scaffold-demo-cursor");
    if (cursor) cursor.style.transform = cursor.style.transform.replace(" scale(.72)", "");
  });
}

function beginSegment() {
  return (Date.now() - startedAt) / 1000;
}

function finishSegment(start) {
  segments.push({ startSeconds: start, endSeconds: (Date.now() - startedAt) / 1000 });
}

try {
  let start = beginSegment();
  await page.goto(appUrl, { waitUntil: "networkidle", timeout: 45_000 });
  await pause(4_500);
  finishSegment(start);

  start = beginSegment();
  await clickWithCursor(page.getByRole("button", { name: "Explore sample", exact: true }));
  await page.waitForURL(/\/planner/, { timeout: 15_000 });
  await pause(7_000);
  finishSegment(start);

  start = beginSegment();
  await clickWithCursor(page.getByRole("button", { name: "See the useful move", exact: true }));
  await pause(7_000);
  finishSegment(start);

  start = beginSegment();
  await clickWithCursor(page.getByRole("link", { name: "Language supports", exact: true }));
  await pause(7_000);
  finishSegment(start);

  start = beginSegment();
  await clickWithCursor(page.getByRole("link", { name: "Lesson flow", exact: true }));
  await pause(7_000);
  finishSegment(start);

  start = beginSegment();
  await clickWithCursor(page.getByRole("link", { name: "Next steps", exact: true }));
  await pause(7_000);
  finishSegment(start);

  start = beginSegment();
  await pause(6_000);
  finishSegment(start);
} finally {
  await context.close();
  await browser.close();
}

const recordedVideo = await video?.path();
if (!recordedVideo) throw new Error("Playwright did not produce a video file.");
await rename(recordedVideo, outputVideo);
await writeFile(outputManifest, JSON.stringify({ durationSeconds: (Date.now() - startedAt) / 1000, segments }, null, 2));
console.log(`Product-demo recording saved to ${outputVideo}`);
