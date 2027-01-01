import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { writeFile } from "node:fs/promises";

export async function installPrintEventProbe(context) {
  await context.addInitScript(() => {
    window.__touchTrace = [];
    for (const type of [
      "pointerdown",
      "pointerup",
      "pointercancel",
      "touchstart",
      "touchend",
      "click",
      "focusin",
    ]) {
      document.addEventListener(
        type,
        (event) => {
          const button = event.target.closest?.("button");
          window.__touchTrace.push({
            type,
            time: performance.now(),
            trusted: event.isTrusted,
            pointerType: event.pointerType,
            target: button?.textContent?.trim() ?? event.target.tagName,
            scrollY,
            focused: document.activeElement?.tagName,
            buttonBox: button?.getBoundingClientRect().toJSON(),
          });
          if (window.__touchTrace.length > 200) window.__touchTrace.shift();
        },
        true,
      );
    }
  });
}

/** Real touch input; the held cases let native scrolling run while input is down. */
export async function runPhonePrintChecks({
  browser,
  origin,
  fixtures,
  output,
}) {
  const results = [];
  const modes = ["phone-on-entry", "resize-after-load", "touch-during-reveal"];
  // CDP lets Chromium target a trusted touch immediately after the reveal starts.
  // WebKit's separate coordinate dispatch can miss a moving target before down;
  // it still covers trusted normal taps and a pointer held across the pending reveal.
  if (browser.browserType().name() === "chromium")
    modes.push("touch-during-scroll");
  for (const mode of modes) {
    for (const { id, gradeLevel, lesson } of fixtures) {
      const context = await browser.newContext({
        viewport:
          mode === "resize-after-load"
            ? { width: 1280, height: 900 }
            : { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      });
      try {
        await installPrintEventProbe(context);
        await context.addInitScript(() => {
          localStorage.setItem("scaffold-onboarding-seen-v1", "true");
          window.__prints = [];
          window.print = () =>
            window.__prints.push(
              document.querySelector(".planner-page")?.dataset.printTarget,
            );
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
        const held = ["touch-during-reveal", "touch-during-scroll"].includes(
          mode,
        );
        if (held) {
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
        if (mode === "resize-after-load")
          await page.setViewportSize({ width: 390, height: 844 });
        const button = page.getByRole("button", {
          name: "Print student page",
          exact: true,
        });
        if (held) {
          await button.evaluate((node) =>
            node.scrollIntoView({ behavior: "instant", block: "center" }),
          );
          if (mode === "touch-during-scroll") await page.clock.runFor(110);
          const box = await button.boundingBox();
          const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          if (browser.browserType().name() === "chromium") {
            const session = await context.newCDPSession(page);
            await session.send("Input.dispatchTouchEvent", {
              type: "touchStart",
              touchPoints: [point],
            });
            await page.clock.runFor(150);
            await page.clock.resume();
            // This is a held gesture, not a settling delay before interaction.
            // Fake timers alone do not advance the browser's native scroll animation.
            await page.waitForTimeout(350);
            await session.send("Input.dispatchTouchEvent", {
              type: "touchEnd",
              touchPoints: [],
            });
            await session.detach();
          } else {
            await page.clock.resume();
            // One protocol action avoids a stale coordinate between separate
            // move/down commands while the native scroll is still moving.
            await page.mouse.click(point.x, point.y, { delay: 350 });
          }
          await page.clock.runFor(50);
        } else await button.tap();
        try {
          if (held)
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
        const events = await page.evaluate(() => window.__touchTrace);
        if (["phone-on-entry", "resize-after-load"].includes(mode)) {
          for (const type of ["touchstart", "touchend", "click"]) {
            assert.ok(
              events.some(
                (event) =>
                  event.type === type &&
                  event.trusted &&
                  event.target === "Print student page",
              ),
              `${mode}: trusted ${type} reaches print button`,
            );
          }
        }
        results.push({
          mode,
          fixture: id,
          prints: await page.evaluate(() => window.__prints),
          events,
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
    `PASS (${browser.browserType().name()}): phone taps invoke student print on entry and after resize; held reveal checks pass; no keyboard fallback`,
  );
}
