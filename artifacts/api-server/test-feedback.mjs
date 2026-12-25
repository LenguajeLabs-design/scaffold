import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";

const temporary = await mkdtemp(path.resolve(".feedback-test-"));
try {
  const clientFile = path.join(temporary, "client.mjs");
  const serverFile = path.join(temporary, "server.mjs");
  await build({
    entryPoints: ["../speak-your-lesson/src/lib/analytics.ts"],
    outfile: clientFile,
    bundle: true,
    platform: "browser",
    format: "esm",
    define: { "import.meta.env.VITE_API_BASE_URL": '""' },
  });
  const storage = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  globalThis.window = {
    location: {
      search:
        "?utm_source=linkedin&utm_medium=social&utm_campaign=phase-ii-teachers&share=private-lesson&name=private-name",
    },
  };
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, ...options, body: JSON.parse(options.body) });
  };
  const client = await import(pathToFileURL(clientFile));
  client.captureCampaignAttribution();
  const campaign = {
    utm_source: "linkedin",
    utm_medium: "social",
    utm_campaign: "phase-ii-teachers",
  };
  for (const [event, surface] of [
    ["lesson_generated", "planner"],
    ["feedback_invitation_viewed", "lesson_plan_card"],
    ["feedback_survey_clicked", "footer"],
  ]) {
    client.trackFunnelEvent(event, surface);
    assert.deepEqual(requests.at(-1).body, { event, surface, campaign });
    assert.equal(requests.at(-1).keepalive, true);
  }
  window.location.search = "";
  const reloaded = await import(`${pathToFileURL(clientFile)}?reload`);
  reloaded.captureCampaignAttribution();
  reloaded.trackFunnelEvent("feedback_survey_clicked", "lesson_plan_card");
  assert.deepEqual(requests.at(-1).body.campaign, campaign);
  window.location.search = `?utm_source=person%40example.com&utm_medium=${"x".repeat(81)}&utm_campaign=free%20text`;
  client.captureCampaignAttribution();
  client.trackFunnelEvent("lesson_generated", "planner");
  assert.deepEqual(requests.at(-1).body, {
    event: "lesson_generated",
    surface: "planner",
  });
  globalThis.sessionStorage = {
    getItem() {
      throw Error("unavailable");
    },
    setItem() {
      throw Error("unavailable");
    },
  };
  window.location.search = "?utm_source=linkedin";
  assert.doesNotThrow(() => client.captureCampaignAttribution());
  globalThis.fetch = () => Promise.reject(Error("offline"));
  assert.doesNotThrow(() =>
    client.trackFunnelEvent("feedback_survey_clicked", "footer"),
  );

  globalThis.feedbackLogs = [];
  globalThis.weeklyEvents = [];
  await build({
    entryPoints: ["src/routes/events.ts"],
    outfile: serverFile,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    plugins: [
      {
        name: "capture-analytics-logs",
        setup(builder) {
          builder.onLoad({ filter: /[/\\]lib[/\\]logger\.ts$/ }, () => ({
            contents:
              "export const logger = { info(value) { globalThis.feedbackLogs.push(value); } };",
            loader: "ts",
          }));
          builder.onLoad({ filter: /[/\\]lib[/\\]weekly-counts\.ts$/ }, () => ({
            contents:
              "export const countWeeklyEvent = async (event) => { globalThis.weeklyEvents.push(event); };",
            loader: "ts",
          }));
        },
      },
    ],
  });
  const { default: router } = await import(pathToFileURL(serverFile));
  const handle = router.stack[0].route.stack[0].handle;
  function send(body) {
    const response = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json() {},
      end() {},
    };
    handle({ body }, response);
    return response.statusCode;
  }
  for (const surface of ["lesson_plan_card", "footer"]) {
    assert.equal(
      send({
        event: "feedback_survey_clicked",
        surface,
        campaign,
        lesson: "private-content",
        name: "private-name",
      }),
      204,
    );
    assert.deepEqual(feedbackLogs.at(-1), {
      type: "funnel",
      event: "feedback_survey_clicked",
      surface,
      campaign,
    });
  }
  assert.equal(send({ event: "lesson_generated", surface: "planner" }), 204);
  assert.equal(
    send({ event: "feedback_invitation_viewed", surface: "lesson_plan_card" }),
    204,
  );
  assert.equal(
    send({ event: "feedback_survey_completed", surface: "footer" }),
    400,
  );
  assert.equal(
    send({ event: "feedback_survey_clicked", surface: "private-name" }),
    400,
  );
  assert.equal(send({ event: "plan_saved", surface: "planner" }), 204);
  for (const event of ["welcome_back_viewed", "welcome_back_answered", "first_plan_created", "plan_in_new_week"]) {
    assert.equal(send({ event, surface: "planner", week: "2026-12-21", observation: "with_frame" }), 204);
    assert.deepEqual(feedbackLogs.at(-1), { type: "funnel", event, surface: "planner" }, "no week or class answer is logged");
    assert.equal(weeklyEvents.at(-1), event);
  }
  assert.equal(
    send({
      event: "feedback_survey_clicked",
      surface: "footer",
      campaign: {
        ...campaign,
        utm_source: "person@example.com",
        utm_medium: "x".repeat(81),
        name: "private-name",
        lesson: "private-content",
      },
    }),
    204,
  );
  assert.deepEqual(feedbackLogs.at(-1).campaign, {
    utm_campaign: "phase-ii-teachers",
  });
  assert.equal(
    send({
      event: "first_print_opened",
      surface: "planner",
      durationMs: 12345,
      printTarget: "student",
      campaign,
      lesson: "private",
      accountId: "private",
      learnerContext: "private",
    }),
    204,
  );
  assert.deepEqual(feedbackLogs.at(-1), {
    type: "funnel",
    event: "first_print_opened",
    surface: "planner",
    durationMs: 12345,
    printTarget: "student",
  });
  for (const durationMs of [-1, 1.5, "120", null, Infinity, 86400001]) {
    assert.equal(
      send({
        event: "first_print_opened",
        surface: "planner",
        durationMs,
        printTarget: "teacher",
      }),
      400,
    );
  }
  assert.equal(
    send({
      event: "first_print_opened",
      surface: "footer",
      durationMs: 1,
      printTarget: "student",
    }),
    400,
  );
  assert.equal(
    send({
      event: "first_print_opened",
      surface: "planner",
      durationMs: 1,
      printTarget: "private",
    }),
    400,
  );

  // No keys, models or wall-clock waiting: exercise the production timer.
  const timingFile = path.join(temporary, "timing.mjs");
  await build({
    entryPoints: ["../speak-your-lesson/src/lib/first-print-timing.ts"],
    outfile: timingFile,
    bundle: true,
    platform: "browser",
    format: "esm",
    define: { "import.meta.env.VITE_API_BASE_URL": '""' },
  });
  const { createFirstPrintTimer } = await import(pathToFileURL(timingFile));
  const timingRequests = [];
  globalThis.fetch = async (url, options) =>
    timingRequests.push({ url, ...options, body: JSON.parse(options.body) });
  let clock = 100;
  const timer = createFirstPrintTimer(() => clock);
  timer.print("teacher");
  timer.start();
  timer.print("teacher");
  assert.equal(
    timingRequests.length,
    0,
    "sample, opened saves and pending generations do not count",
  );
  timer.ready();
  clock = 12400;
  timer.print("student");
  timer.print("teacher");
  assert.equal(
    timingRequests.length,
    1,
    "only the first print per generation counts",
  );
  assert.deepEqual(timingRequests[0].body, {
    event: "first_print_opened",
    surface: "planner",
    durationMs: 12300,
    printTarget: "student",
  });
  assert.equal(timingRequests[0].credentials, "omit");
  assert.equal(timingRequests[0].keepalive, true);
  timer.start();
  timer.cancel();
  timer.ready();
  timer.print("teacher");
  assert.equal(
    timingRequests.length,
    1,
    "failed or abandoned generation does not count",
  );
  timer.start();
  timer.ready();
  clock += 86400001;
  timer.print("teacher");
  assert.equal(
    timingRequests.length,
    1,
    "expired timing is not fabricated or clamped",
  );
  const brokenTimer = createFirstPrintTimer(
    () => clock,
    () => {
      throw Error("offline");
    },
  );
  brokenTimer.start();
  brokenTimer.ready();
  assert.doesNotThrow(() => brokenTimer.print("teacher"));
  console.log(
    "PASS: feedback event validation, click sources, campaign persistence, privacy filtering, and offline/storage failure handling",
  );
} finally {
  await rm(temporary, { recursive: true, force: true });
}
