import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(await readFile(new URL("./scaffold-social.html", import.meta.url), "utf8"));
  await page.screenshot({ path: fileURLToPath(new URL("../artifacts/speak-your-lesson/public/scaffold-social.png", import.meta.url)) });
  console.log("Rendered 1200 × 630 Scaffold sharing image.");
} finally {
  await browser.close();
}
