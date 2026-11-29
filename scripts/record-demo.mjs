import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const workspaceDirectory = path.resolve(scriptDirectory, "..");
const videoDirectory = path.join(workspaceDirectory, "demo-videos");
const appUrl = process.env.DEMO_URL ?? "https://scaffolded.app/";

function pause(page, milliseconds = 900) {
  return page.waitForTimeout(milliseconds);
}

await mkdir(videoDirectory, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  recordVideo: {
    dir: videoDirectory,
    size: { width: 1440, height: 1000 },
  },
});
const page = await context.newPage();
const video = page.video();

try {
  await page.goto(appUrl, { waitUntil: "networkidle", timeout: 45_000 });
  await page.getByRole("button", { name: "Explore sample", exact: true }).click();
  await page.waitForURL(/\/planner/, { timeout: 15_000 });
  await pause(page, 1_200);

  await page.getByTestId("button-sample-see-move").click();
  await pause(page, 1_200);

  const explanation = page.getByTestId("activation-summary");
  await explanation.scrollIntoViewIfNeeded();
  await explanation.locator("summary").click();
  await pause(page, 1_500);

  await page.getByTestId("button-sample-use-with-lesson").click();
  await page.getByTestId("input-notes").first().scrollIntoViewIfNeeded();
  await pause(page, 1_500);
} finally {
  await context.close();
  await browser.close();
}

const recordedVideo = await video?.path();
if (!recordedVideo) {
  throw new Error("Playwright did not produce a video file.");
}

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const outputPath = path.join(videoDirectory, `scaffold-demo-${timestamp}.webm`);
await rename(recordedVideo, outputPath);
console.log(`Demo recording saved to ${outputPath}`);
