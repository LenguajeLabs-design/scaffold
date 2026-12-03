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
      contents: 'export { buildLessonPlanPrompt } from "./src/services/prompts.ts"; export { GenerateLessonPlanResponse } from "@workspace/api-zod";',
      resolveDir: process.cwd(),
    },
    outfile, bundle: true, platform: "node", format: "esm",
  });
  const { buildLessonPlanPrompt, GenerateLessonPlanResponse } = await import(pathToFileURL(outfile));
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
    const legacy = { ...complete };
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
