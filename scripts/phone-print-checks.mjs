import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { writeFile } from "node:fs/promises";

/** Real touch input; no keyboard fallback and no sleeps to hide result-reveal races. */
export async function runPhonePrintChecks({
  browser,
  origin,
  fixtures,
  output,
}) {
  const results = [];
  for (const mode of [
    "phone-on-entry",
    "resize-after-load",
    "original-pointer-click",
    "touch-during-reveal",
  ]) {
    const cases =
      mode === "original-pointer-click"
        ? Array.from({ length: 8 }, () => fixtures).flat()
        : fixtures;
    for (const { id, gradeLevel, lesson } of cases) {
      const context = await browser.newContext({
        viewport: ["resize-after-load", "original-pointer-click"].includes(mode)
          ? { width: 1280, height: 900 }
          : { width: 390, height: 844 },
        hasTouch: mode !== "original-pointer-click",
        isMobile: mode !== "original-pointer-click",
      });
      try {
        await context.addInitScript(() => {
          localStorage.setItem("scaffold-onboarding-seen-v1", "true");
          window.__prints = [];
          window.__touchTrace = [];
          window.print = () =>
            window.__prints.push(
              document.querySelector(".planner-page")?.dataset.printTarget,
            );
          for (const type of [
            "pointerdown",
            "pointerup",
            "pointercancel",
            "touchstart",
            "touchend",
            "click",
          ]) {
            document.addEventListener(
              type,
              (event) =>
                window.__touchTrace.push({
                  type,
                  target:
                    event.target.closest?.("button")?.textContent?.trim() ??
                    event.target.tagName,
                  scrollY,
                  focused: document.activeElement?.tagName,
                }),
              true,
            );
          }
        });
        await context.route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (!url.pathname.startsWith("/api/"))
            return url.origin === origin ? route.continue() : route.abort();
          assert.ok(
            !/generate/.test(route.request().url()),
            "phone print makes no generation call",
          );
          return route.fulfill({
            json: { requireAccessCode: false, googleClientId: null },
          });
        });
        const page = await context.newPage();
        if (mode === "touch-during-reveal") {
          await page.clock.install({ time: new Date("2026-12-26T00:00:00Z") });
          await page.clock.pauseAt(new Date("2026-12-26T00:00:01Z"));
        }
        const plan = {
          version: 1,
          plan: {
            lesson,
            gradeLevel,
            languageSupportLevel: "4",
            topic: "Fictional phone print",
          },
        };
        await page.goto(
          `${origin}/planner/?share=g.${gzipSync(Buffer.from(JSON.stringify(plan))).toString("base64url")}`,
        );
        await page
          .getByRole("heading", { name: lesson.title, exact: true })
          .waitFor();
        if (["resize-after-load", "original-pointer-click"].includes(mode))
          await page.setViewportSize({ width: 390, height: 844 });
        const button = page.getByRole("button", {
          name: "Print student page",
          exact: true,
        });
        if (mode === "touch-during-reveal") {
          await button.evaluate((node) =>
            node.scrollIntoView({ behavior: "instant", block: "center" }),
          );
          const box = await button.boundingBox();
          const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          if (browser.browserType().name() === "chromium") {
            const session = await context.newCDPSession(page);
            await session.send("Input.dispatchTouchEvent", {
              type: "touchStart",
              touchPoints: [point],
            });
            await page.clock.runFor(150);
            await session.send("Input.dispatchTouchEvent", {
              type: "touchEnd",
              touchPoints: [],
            });
            await session.detach();
          } else {
            await page.mouse.move(point.x, point.y);
            await page.mouse.down();
            await page.clock.runFor(150);
            await page.mouse.up();
          }
          await page.clock.runFor(50);
        } else if (mode === "original-pointer-click") await button.click();
        else await button.tap();
        try {
          if (mode === "touch-during-reveal")
            assert.deepEqual(await page.evaluate(() => window.__prints), [
              "student",
            ]);
          else
            await page.waitForFunction(
              () =>
                window.__prints.length === 1 &&
                window.__prints[0] === "student",
              null,
              { timeout: 2000 },
            );
        } catch (error) {
          await writeFile(
            `${output}/phone-print-${browser.browserType().name()}-failure.json`,
            JSON.stringify(
              {
                mode,
                fixture: id,
                prints: await page.evaluate(() => window.__prints),
                events: await page.evaluate(() => window.__touchTrace),
              },
              null,
              2,
            ),
          );
          console.error(
            "PHONE TAP FAILURE",
            mode,
            id,
            await page.evaluate(() => window.__touchTrace),
          );
          await page.screenshot({
            path: `${output}/${mode}-${id}-tap-failure.png`,
          });
          throw error;
        }
        results.push({
          mode,
          fixture: id,
          prints: await page.evaluate(() => window.__prints),
          events: await page.evaluate(() => window.__touchTrace),
        });
        await page.evaluate(() =>
          window.dispatchEvent(new Event("afterprint")),
        );
        await page.close();
      } finally {
        await context.close();
      }
    }
  }
  await writeFile(
    `${output}/phone-print-${browser.browserType().name()}.json`,
    JSON.stringify(results, null, 2),
  );
  console.log(
    "PASS: phone touch opens student print on entry, after resize and during delayed result reveal; no keyboard fallback",
  );
}
