// Focused privacy regression runner. The full planner suite runs these too.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { runPrivacyChecks } from "./privacy-checks.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "artifacts/speak-your-lesson/dist/public");
const { build } = createRequire(path.join(root, "artifacts/api-server/package.json"))("esbuild");
const bundled = await build({ entryPoints: [path.join(root, "artifacts/speak-your-lesson/src/data/demo-lesson.ts")], bundle: true, platform: "node", format: "esm", write: false });
const { DEMO_LESSON_PLAN: sample } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    let file = path.resolve(publicDir, "." + new URL(req.url, "http://localhost").pathname);
    if (file !== publicDir && !file.startsWith(publicDir + path.sep)) { res.writeHead(404).end(); return; }
    if ((await stat(file).catch(() => null))?.isDirectory()) file = path.join(file, "index.html");
    const data = await readFile(file).catch(() => null);
    res.writeHead(data ? 200 : 404, { "Content-Type": mime[path.extname(file)] ?? "application/octet-stream" });
    res.end(data ?? "Not found");
  } catch { res.writeHead(500).end(); }
});
let browser;
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  browser = await chromium.launch({ headless: true });
  await runPrivacyChecks(browser, { origin: `http://127.0.0.1:${server.address().port}`, sample });
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
