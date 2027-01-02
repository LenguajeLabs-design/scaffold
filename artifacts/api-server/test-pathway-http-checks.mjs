import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

/** Called by the guarded local-PostgreSQL suite. Real middleware/store; fake AI. */
export async function runPathwayHttpChecks({
  api,
  pool,
  httpBase,
  claims,
  OAuth2Client,
  testToken,
  reset,
  age,
  googleTeacher,
  reserve,
}) {
  await reset();
  await api.initializeAccountStore();
  const originalVerify = OAuth2Client.prototype.verifyIdToken;
  OAuth2Client.prototype.verifyIdToken = async () => ({
    getPayload: () => claims,
  });
  const post = (route, body, signed = true) =>
    fetch(`${httpBase}/api/${route}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
        ...(signed ? { Authorization: `Bearer ${testToken}` } : {}),
      },
      body: JSON.stringify(body),
    });
  const input = {
    curriculumText:
      "HTTP-SOURCE-MARKER-1836 " +
      "Fictional curriculum language. ".repeat(650),
    gradeLevel: "Grade 5",
    weeks: 8,
  };
  const questions = {
    reading: "A fictional argument unit.",
    questions: Array.from({ length: 3 }, (_, i) => ({
      question: `Which language choice ${i + 1}?`,
      why: "It shapes the support.",
      options: [{ label: "Explain reasons" }, { label: "Evaluate evidence" }],
    })),
  };
  const completion = (value) => ({
    choices: [{ message: { content: JSON.stringify(value) } }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  });
  const sample = JSON.parse(
    await readFile("fixtures/pathway-template.json", "utf8"),
  );
  const modelDraft = {
    ...sample,
    evidenceToGather: "Ask for an original explanation of a chosen reason.",
    studentOwnedWork:
      "Students choose claims and evidence and compose their own meaning.",
    fadeWhen:
      "Reduce the frame after students link evidence to a claim independently.",
    changeOrIncreaseWhen:
      "Add partner rehearsal if students cannot explain the connection.",
    notes: api.draftNoteParts.map((part) => ({
      part,
      source: "suggestion",
      why: "A generated application to the unit.",
    })),
  };
  try {
    assert.equal((await post("pathway/questions", input, false)).status, 401);
    globalThis.providerStub = async (request) => {
      assert.equal(request.store, false);
      assert.equal(request.response_format.type, "json_schema");
      assert.equal(request.response_format.json_schema.strict, true);
      assert.equal(
        request.response_format.json_schema.schema.additionalProperties,
        false,
      );
      globalThis.providerCalls++;
      return completion(questions);
    };
    for (const curriculumText of [
      "x".repeat(24000),
      "漢".repeat(9333) + "a",
      "Fictional unit\u0000".repeat(1200),
    ]) {
      await reset();
      assert.equal(
        (await post("pathway/questions", { ...input, curriculumText })).status,
        200,
        "accepted limits and JSON escaping pass the real parser",
      );
    }
    await reset();
    let response = await post("pathway/questions", input);
    assert.equal(
      response.status,
      200,
      "more than 16 KB passes actual middleware",
    );
    const q = await response.json();
    assert.ok(q.draftSession);
    assert.equal(globalThis.providerCalls, 1);
    assert.equal(
      Number(
        (
          await pool.query(
            "SELECT count(*) AS n FROM beta_generation_requests WHERE outcome='completed'",
          )
        ).rows[0].n,
      ),
      1,
    );
    const answers = [
      {
        question: "Which language?",
        answer:
          "HTTP-ANSWER-MARKER-8937 This fictional answer must never be stored.",
      },
    ];
    const draft = { ...input, answers, draftSession: q.draftSession };
    await age();
    globalThis.providerStub = async () => {
      globalThis.providerCalls++;
      throw { status: 429 };
    };
    assert.equal((await post("pathway/draft", draft)).status, 503);
    await age();
    assert.equal(
      (await (await post("pathway/allowance", {})).json()).remaining,
      5,
    );
    globalThis.providerStub = async () => {
      globalThis.providerCalls++;
      return completion({ ...modelDraft, finalTask: "" });
    };
    assert.equal(
      (await post("pathway/draft", draft)).status,
      503,
      "an incomplete AI draft fails validation",
    );
    assert.equal(
      (await (await post("pathway/allowance", {})).json()).remaining,
      5,
      "invalid drafts do not use personal allowance",
    );
    await age();
    globalThis.providerStub = async (request) => {
      assert.equal(request.response_format.type, "json_schema");
      assert.equal(
        request.response_format.json_schema.schema.properties.stages.maxItems,
        5,
      );
      globalThis.providerCalls++;
      return completion(modelDraft);
    };
    response = await post("pathway/draft", draft);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(
      globalThis.providerCalls,
      4,
      "provider/validation retries did not request questions again",
    );
    assert.equal(
      (await (await post("pathway/allowance", {})).json()).remaining,
      4,
      "two successful generations total",
    );
    response = await post("account/units", {
      pathway: { ...result.pathway, sourceText: input.curriculumText, answers },
    });
    assert.equal(response.status, 200);
    const row = (
      await pool.query(
        "SELECT pathway FROM scaffold_units WHERE client_id=$1",
        [result.pathway.id],
      )
    ).rows[0].pathway;
    assert.equal(row.generation.kind, "ai-draft");
    assert.match(
      row.generation.readinessGate,
      /content knowledge.*target-text understanding.*language awareness.*supported rehearsal/,
    );
    for (const marker of [
      "HTTP-SOURCE-MARKER-1836",
      "HTTP-ANSWER-MARKER-8937",
      "sourceText",
      "answers",
      q.draftSession,
    ])
      assert.ok(
        !JSON.stringify(row).includes(marker),
        "no source/answers/receipt in real account storage",
      );
    const dense = {
      ...result.pathway,
      id: randomUUID(),
      overview: "語".repeat(2000),
      finalTask: "語".repeat(500),
      sustainedObjective: "語".repeat(500),
      stages: result.pathway.stages.map((stage) => ({
        ...stage,
        focus: "語".repeat(300),
        heavierFrame: "語".repeat(500),
        lighterFrame: "語".repeat(500),
      })),
    };
    assert.ok(
      Buffer.byteLength(JSON.stringify({ pathway: dense })) > 16 * 1024,
    );
    assert.equal(
      (await post("account/units", { pathway: dense })).status,
      200,
      "dense generated pathways pass real save middleware",
    );
    assert.equal(
      (await (await post("pathway/allowance", {})).json()).remaining,
      4,
      "account saves do not use generations",
    );
    const operational = JSON.stringify(
      (await pool.query("SELECT * FROM beta_generation_requests")).rows,
    );
    const logs = globalThis.usageLogs.join("");
    assert.ok(
      logs.length > 0,
      "actual logger and HTTP serializers were captured",
    );
    for (const marker of [
      "HTTP-SOURCE-MARKER-1836",
      "HTTP-ANSWER-MARKER-8937",
      testToken,
    ])
      assert.ok(
        !operational.includes(marker) && !logs.includes(marker),
        "no raw input or credentials in operational SQL/logs",
      );
    const before = globalThis.providerCalls;
    assert.equal(
      (
        await post("pathway/questions", {
          ...input,
          curriculumText: "x".repeat(24001),
        })
      ).status,
      400,
    );
    assert.equal(
      (await post("pathway/questions", { ...input, weeks: 2.5 })).status,
      400,
    );
    assert.equal(
      (
        await post("pathway/questions", {
          ...input,
          title: "student names and IEP notes",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("pathway/questions", {
          ...input,
          curriculumText: "漢".repeat(10000),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("pathway/questions", {
          ...input,
          curriculumText: "漢".repeat(9333) + "ab",
        })
      ).status,
      400,
      "28,001 UTF-8 bytes are refused",
    );
    assert.equal(
      (
        await post("pathway/draft", {
          ...draft,
          answers: [
            { question: "Class?", answer: "student names and IEP notes" },
          ],
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await post("pathway/questions", {
          ...input,
          curriculumText: "x".repeat(200000),
        })
      ).status,
      413,
    );
    assert.equal(
      (await post("lesson-plan/generate", { notes: "x".repeat(17000) })).status,
      400,
      "the existing lesson parser and error response remain unchanged",
    );
    assert.equal(
      globalThis.providerCalls,
      before,
      "invalid input makes no paid call",
    );
    await reset();
    for (let i = 0; i < 5; i++) {
      await api.finish(await reserve(googleTeacher), "completed");
      await age();
    }
    globalThis.providerStub = async () => {
      globalThis.providerCalls++;
      return completion(questions);
    };
    assert.equal((await post("pathway/questions", input)).status, 429);
    assert.equal(
      globalThis.providerCalls,
      0,
      "one remaining allowance cannot strand paid questions",
    );
    await reset();
    globalThis.providerStub = async () => completion(questions);
    const retryQ = await (await post("pathway/questions", input)).json();
    globalThis.providerStub = async () => {
      globalThis.providerCalls++;
      throw { status: 500 };
    };
    for (let i = 0; i < 3; i++) {
      await age();
      assert.equal(
        (
          await post("pathway/draft", {
            ...input,
            answers: [],
            draftSession: retryQ.draftSession,
          })
        ).status,
        503,
      );
    }
    await age();
    const calls = globalThis.providerCalls;
    const denied = await post("pathway/draft", {
      ...input,
      answers: [],
      draftSession: retryQ.draftSession,
    });
    assert.equal(denied.status, 429);
    assert.equal((await denied.json()).code, "retry_limit");
    assert.equal(globalThis.providerCalls, calls);
    assert.equal(
      (await (await post("pathway/allowance", {})).json()).remaining,
      5,
      "failed drafts leave only the questions charge",
    );
    console.log(
      "PASS: real HTTP pathway bounds/auth/privacy, account attribution/stripping, source-free logs/SQL, two-success retry accounting, one-left admission and durable three-attempt cap.",
    );
  } finally {
    OAuth2Client.prototype.verifyIdToken = originalVerify;
  }
}
