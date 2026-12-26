import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const temporary = await mkdtemp(path.resolve(".instructional-test-"));
try {
  const outfile = path.join(temporary, "contract.mjs");
  await build({
    stdin: {
      contents: 'export { buildLessonPlanPrompt, buildClassroomSupportPrompt } from "./src/services/prompts.ts"; export { GenerateLessonPlanResponse, GenerateLessonPlanBody, GenerateClassroomSupportBody, GenerateHomeLanguageBridgeBody } from "@workspace/api-zod"; export { validateLessonPlanOutput } from "./src/lib/lesson-xray.ts";',
      resolveDir: process.cwd(),
    },
    outfile, bundle: true, platform: "node", format: "esm",
  });
  const { buildLessonPlanPrompt, buildClassroomSupportPrompt, validateLessonPlanOutput, GenerateLessonPlanResponse, GenerateLessonPlanBody, GenerateClassroomSupportBody, GenerateHomeLanguageBridgeBody } = await import(pathToFileURL(outfile));
  const requests = [
    [GenerateLessonPlanBody, { notes: "Fictional planning request.", languageSupportLevel: "3", topic: "Science" }],
    [GenerateClassroomSupportBody, { need: "Explain a scientific claim.", languageSupportLevel: "3" }],
    [GenerateHomeLanguageBridgeBody, { keyVocabulary: ["evidence"], lessonGoal: "Justify a claim with evidence.", languages: ["Spanish"] }],
  ];
  for (const [schema, body] of requests) {
    for (let grade = 1; grade <= 12; grade++) assert.ok(schema.safeParse({ ...body, gradeLevel: `Grade ${grade}` }).success, `Grade ${grade} request accepted`);
    for (const gradeLevel of ["Grade 13", "Grade 0", "K"]) assert.equal(schema.safeParse({ ...body, gradeLevel }).success, false, `${gradeLevel} rejected`);
  }
  const bands = [
    [1, 2, "Grades 1–2:", "notice patterns, sequence events"],
    [3, 5, "Grades 3–5:", "explain ideas, use evidence"],
    [6, 8, "Grades 6–8:", "investigate systems, classify using criteria"],
    [9, 10, "Grades 9–10:", "analyze interacting causes, evaluate sources and models"],
    [11, 12, "Grades 11–12:", "evaluate competing theories, synthesize complex evidence"],
  ];
  const ageRule = "Grade sets the intellectual demand, examples and tone; language support level sets how much language help is given. At Intensive or High support in Grades 6–12, simplify the language, not the ideas: keep age-appropriate content, examples and tone, and never use childish themes, imagery or reading-level texts below the students' age.";
  for (let grade = 1; grade <= 12; grade++) {
    const [, , label, demand] = bands.find(([min, max]) => grade >= min && grade <= max);
    for (const languageSupportLevel of ["1", "2", "3", "4", "5", "6"]) {
      const args = { gradeLevel: `Grade ${grade}`, languageSupportLevel, topic: "Fictional investigation", notes: "", need: "Explain a claim using evidence." };
      for (const prompt of [buildLessonPlanPrompt(args), buildClassroomSupportPrompt(args)]) {
        assert.doesNotMatch(prompt.systemPrompt + prompt.userPrompt, /elementary/i);
        for (const text of [prompt.systemPrompt, prompt.userPrompt]) {
          assert.ok(text.includes(ageRule), `Grade ${grade}: age and language support remain distinct`);
          assert.match(text, /never infer student readiness from grade or support level alone/i);
        }
        const lines = prompt.userPrompt.split("\n").filter(line => /^Grades \d/.test(line));
        assert.equal(lines.length, 1, "exactly one band guide");
        assert.ok(lines[0].startsWith(label) && lines[0].includes(demand), `Grade ${grade}: correct band and demands`);
        assert.ok(lines[0].split(/\s+/).length <= 35, "band guide at most 35 words");
        if (grade >= 3 && grade <= 5) {
          for (const wording of ["explain ideas", "use evidence", "compare information", "manage academic vocabulary", "participate in organized discussion and writing", "develop reasoning", "organize multi-part responses", "use evidence intentionally", "compare perspectives", "revise for clarity and precision"]) assert.ok(lines[0].includes(wording), wording);
        }
      }
    }
  }
  console.log("PASS: all three requests accept Grades 1–12 and reject Grade 13, Grade 0 and K; lesson/Copilot prompts use the correct short band guide and retain age-appropriate thinking at every support level. No model calls.");
  const scenarios = JSON.parse(await readFile(new URL("./fixtures/instructional-scenarios.json", import.meta.url)));
  for (const scenario of scenarios) {
    const prompt = buildLessonPlanPrompt(scenario);
    assert.ok(prompt.userPrompt.includes(scenario.notes), scenario.id);
    const context = prompt.userPrompt.split("Canonical guide context:\n")[1].split("Teacher's Classroom Evidence")[0];
    assert.ok(!scenario.notes || !context.includes(scenario.notes), `${scenario.id}: observations must not become source material`);
    assert.ok(context.includes("no human-approved unit profile is active"));
    if (scenario.sourceMaterial) {
      assert.ok(!context.includes(scenario.sourceMaterial));
      assert.ok(prompt.userPrompt.includes(scenario.sourceMaterial));
    }
    const shape = JSON.parse(prompt.userPrompt.split("with exactly this structure:\n")[1]);
    const complete = {
      ...shape,
      instructionalReasoning: { ...shape.instructionalReasoning, judgmentStatus: scenario.expectedJudgment },
    };
    assert.ok(GenerateLessonPlanResponse.safeParse({ ...complete, lessonXray: undefined }).success);
    const target = complete.sentenceFrames[1];
    assert.equal(validateLessonPlanOutput({ ...complete, teachingMoveFrame: target }).teachingMoveFrame, target, "exact target-frame link survives validation");
    assert.equal(validateLessonPlanOutput({ ...complete, teachingMoveFrame: "An unlisted frame ____." }).teachingMoveFrame, undefined, "unlisted link is discarded so the teacher can choose");
    assert.match(prompt.userPrompt, /never choose by list order or length/);
    const legacy = { ...complete };
    delete legacy.teachingMoveFrame;
    delete legacy.instructionalReasoning;
    delete legacy.scaffoldSummary;
    delete legacy.lessonXray;
    assert.ok(GenerateLessonPlanResponse.safeParse(legacy).success, "existing saved plans remain valid");
    assert.ok(!GenerateLessonPlanResponse.safeParse({
      ...complete, instructionalReasoning: { ...complete.instructionalReasoning, judgmentStatus: "certified" },
    }).success, "invalid evidence judgments are rejected");
  }
  const requestedUnit = buildLessonPlanPrompt({ ...scenarios[0], unitProfile: "Grade 4 Discipline-Based Writing" });
  assert.ok(!requestedUnit.systemPrompt.includes("Make the most reasonable teacher-friendly assumptions"));
  assert.ok(requestedUnit.userPrompt.includes("no approved unit curriculum profile is active"));
  console.log(`Instructional contract passed for ${scenarios.length} review scenarios; legacy outputs accepted and invalid judgments rejected. No model calls made.`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
