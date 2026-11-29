import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const workspace = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const frontend = path.join(workspace, "artifacts/speak-your-lesson");
const requireFrontend = createRequire(path.join(frontend, "package.json"));
const { createServer } = await import(requireFrontend.resolve("vite"));
const clientId = "123456789-regression.apps.googleusercontent.com";
const config = {
  googleClientId: clientId,
  dailyLimit: 4,
  accountDailyLimit: 6,
  requireAccessCode: false,
};
const credential = "regression-only-google-credential";
const library = `
  window.__googleInitializations = 0;
  window.google = { accounts: { id: {
    initialize(options) {
      window.__googleInitializations++;
      window.__googleOptions = options;
    },
    renderButton(element, options) {
      (window.__googleButtonStates ??= []).push(options.state);
      const button = document.createElement('button');
      button.textContent = 'Continue with Google';
      button.style.cssText = 'height:40px;width:' + options.width + 'px;border:1px solid #747775;border-radius:4px;background:white';
      button.onclick = () => window.__googleOptions.callback({ credential: ${JSON.stringify(credential)}, state: options.state });
      element.appendChild(button);
    }
  } } };
`;

let browser;
let server;
try {
  browser = await chromium.launch({ headless: true });
  for (const bakedClientId of [clientId, ""]) {
    server = await createServer({
      configFile: path.join(frontend, "vite.config.ts"),
      define: {
        "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify(bakedClientId),
      },
      server: { host: "127.0.0.1", port: 0 },
    });
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;

    async function scenario(
      {
        holdConfig = false,
        failLibrary = false,
        failConfig = false,
        timeoutLibrary = false,
      } = {},
      check,
    ) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1100 },
      });
      await context.addInitScript(() =>
        localStorage.setItem("scaffold-onboarding-seen-v1", "true"),
      );
      let releaseConfig;
      let releaseLibrary;
      const configWait = new Promise((resolve) => {
        releaseConfig = resolve;
      });
      const libraryWait = new Promise((resolve) => {
        releaseLibrary = resolve;
      });
      const requests = { config: 0, library: 0, validation: [] };
      const errors = [];
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.href.startsWith("https://accounts.google.com/gsi/client")) {
          requests.library++;
          if (requests.library === 1) {
            await libraryWait;
            if (failLibrary || timeoutLibrary) {
              await route.abort().catch(() => undefined);
              return;
            }
          }
          await route.fulfill({
            contentType: "application/javascript",
            body: library,
          });
        } else if (url.pathname === "/api/access/config") {
          requests.config++;
          if (holdConfig && requests.config === 1) await configWait;
          await route.fulfill(
            failConfig && requests.config === 1
              ? { status: 503, json: { error: "Configuration unavailable" } }
              : { json: config },
          );
        } else if (url.pathname === "/api/access/validate") {
          requests.validation.push(route.request().headers().authorization);
          await route.fulfill({
            status: 401,
            json: { error: "This test account is not an admin." },
          });
        } else if (url.pathname.startsWith("/api/")) {
          await route.fulfill({ status: 204 });
        } else if (url.origin === origin) await route.continue();
        else await route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await check({ page, requests, releaseConfig, releaseLibrary, origin });
        assert.deepEqual(errors, [], "no runtime page errors");
      } finally {
        releaseConfig();
        releaseLibrary();
        await context.close();
      }
    }

    if (bakedClientId) {
      await scenario(
        { holdConfig: true },
        async ({ page, requests, releaseConfig, releaseLibrary, origin }) => {
          await page.goto(`${origin}/admin`, { waitUntil: "domcontentloaded" });
          await page
            .getByRole("status")
            .filter({ hasText: "Loading Google sign-in" })
            .waitFor();
          assert.equal(requests.config, 1);
          assert.equal(requests.library, 1);
          releaseLibrary();
          const google = page.getByRole("button", {
            name: "Continue with Google",
            exact: true,
          });
          await google.waitFor();
          // The API response is still held: rendering must not depend on it.
          assert.equal(
            await page.evaluate(() => window.__googleOptions.client_id),
            clientId,
          );
          assert.match(
            await page.evaluate(() => window.__googleButtonStates[0]),
            /^[A-Za-z0-9_-]{16,128}$/,
            "the identifier sent as OAuth state contains only URL-safe ASCII",
          );
          assert.equal(
            await page.getByTestId("button-unlock").isDisabled(),
            true,
          );
          await google.click();
          await page
            .getByText("Admin sign-in ready.", { exact: true })
            .waitFor();
          await page.getByTestId("button-unlock").click();
          await page
            .getByText("This test account is not an admin.", { exact: true })
            .waitFor();
          assert.deepEqual(
            requests.validation,
            [`Bearer ${credential}`],
            "Google credentials still go to server verification",
          );
          await page.setViewportSize({ width: 390, height: 1100 });
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
          );
          await mkdir(path.join(workspace, "test-results/google-sign-in"), {
            recursive: true,
          });
          releaseConfig();
          await page.screenshot({
            path: path.join(
              workspace,
              "test-results/google-sign-in/admin-mobile.png",
            ),
            fullPage: true,
          });
          console.log(
            "PASS: Google button renders with API held pending; credentials reach server; mobile fits",
          );
        },
      );

      await scenario({}, async ({ page, requests, releaseLibrary, origin }) => {
        await page.goto(`${origin}/planner`, { waitUntil: "domcontentloaded" });
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await page
          .getByRole("status")
          .filter({ hasText: "Loading Google sign-in" })
          .waitFor();
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        releaseLibrary();
        await page
          .getByRole("button", { name: "Continue with Google", exact: true })
          .waitFor();
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Continue with Google", exact: true })
          .waitFor();
        assert.equal(
          requests.library,
          1,
          "closing a dialog does not restart the Google download",
        );
        assert.equal(requests.config, 1);
        assert.equal(
          await page.evaluate(() => window.__googleInitializations),
          1,
        );
        assert.equal(
          await page.locator("#google-identity-services").count(),
          1,
        );
        const states = await page.evaluate(() => window.__googleButtonStates);
        assert.equal(states.length, 2);
        assert.equal(
          new Set(states).size,
          2,
          "remounted buttons have distinct callback identifiers",
        );
        for (const state of states)
          assert.match(state, /^[A-Za-z0-9_-]{16,128}$/);
        await page
          .getByRole("button", { name: "Continue with Google", exact: true })
          .click();
        await page
          .getByText(
            "We couldn’t connect that Google account. Please try again.",
            { exact: true },
          )
          .waitFor();
        console.log(
          "PASS: reopened buttons use distinct ASCII state, route credentials to the current callback, and reuse one Google initialization",
        );
      });

      for (const timeoutLibrary of [false, true]) {
        await scenario(
          { failLibrary: !timeoutLibrary, timeoutLibrary },
          async ({ page, requests, releaseLibrary, origin }) => {
            if (timeoutLibrary) await page.clock.install();
            await page.goto(`${origin}/admin`, {
              waitUntil: "domcontentloaded",
            });
            await page
              .getByRole("status")
              .filter({ hasText: "Loading Google sign-in" })
              .waitFor();
            if (timeoutLibrary) {
              await page.clock.runFor(15_100);
              await page
                .getByRole("button", { name: "Retry Google sign-in" })
                .waitFor();
              releaseLibrary();
              await page.clock.resume();
            } else releaseLibrary();
            await page
              .getByRole("button", { name: "Retry Google sign-in" })
              .click();
            await page
              .getByRole("button", {
                name: "Continue with Google",
                exact: true,
              })
              .waitFor();
            assert.equal(requests.library, 2);
            console.log(
              `PASS: ${timeoutLibrary ? "timed-out" : "failed"} Google download recovers with Retry`,
            );
          },
        );
      }
    } else {
      for (const failConfig of [false, true]) {
        await scenario(
          { holdConfig: true, failConfig },
          async ({ page, requests, releaseConfig, releaseLibrary, origin }) => {
            await page.goto(`${origin}/admin`, {
              waitUntil: "domcontentloaded",
            });
            await page
              .getByRole("status")
              .filter({ hasText: "Loading Google sign-in" })
              .waitFor();
            assert.equal(requests.config, 1);
            assert.equal(
              requests.library,
              1,
              "Google starts before the config response even without a baked client ID",
            );
            releaseLibrary();
            releaseConfig();
            if (failConfig)
              await page
                .getByRole("button", { name: "Retry Google sign-in" })
                .click();
            await page
              .getByRole("button", {
                name: "Continue with Google",
                exact: true,
              })
              .waitFor();
            assert.equal(requests.config, failConfig ? 2 : 1);
            assert.equal(requests.library, 1);
            console.log(
              `PASS: runtime config fallback ${failConfig ? "retries a failed request" : "shares its request and downloads Google in parallel"}`,
            );
          },
        );
      }
    }
    await server.close();
    server = undefined;
  }
} finally {
  await browser?.close();
  await server?.close();
}
