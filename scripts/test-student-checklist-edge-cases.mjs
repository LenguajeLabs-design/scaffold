import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const workspace = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const { build } = createRequire(
  path.join(workspace, "artifacts/api-server/package.json"),
)("esbuild");
const bundle = await build({
  stdin: {
    contents: `
    export { studentPrintPrompts, isOralStudentTask } from "./artifacts/speak-your-lesson/src/lib/lesson-print-presentation";
    export { nextStudentMaterials } from "./artifacts/speak-your-lesson/src/lib/lesson-check-in";
    export { DEMO_LESSON_PLAN } from "./artifacts/speak-your-lesson/src/data/demo-lesson";
  `,
    resolveDir: workspace,
    loader: "ts",
  },
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const {
  studentPrintPrompts,
  isOralStudentTask,
  nextStudentMaterials,
  DEMO_LESSON_PLAN,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
const base = {
  ...DEMO_LESSON_PLAN,
  teacherNotes: "",
  instructionalReasoning: undefined,
  sentenceFrames: ["First, ____. Then, ____."],
  scaffoldPlan: "Rehearse the event sequence.",
  exitTicket: "Review the event sequence.",
};

test("explicit writing requirements keep a retell's original and next worksheets written", () => {
  const retell = {
    ...base,
    contentObjective: "Students will retell a fictional event in sequence.",
    languageObjective: "Use first, then and finally.",
    mainActivity: "Retell the supplied event sequence.",
  };
  for (const field of ["languageObjective", "mainActivity", "exitTicket"]) {
    const lesson = {
      ...retell,
      [field]: "Write a five-sentence retelling in a paragraph.",
    };
    assert.equal(
      isOralStudentTask(lesson),
      false,
      `${field}: writing takes precedence over the retell keyword`,
    );
    assert.ok(
      studentPrintPrompts(lesson).checklist.includes(
        "Read my sentence and check the meaning.",
      ),
    );
    for (const choice of ["fade", "hold", "increase"]) {
      assert.ok(
        !nextStudentMaterials(lesson, choice).checklist.includes(
          "Say, point to or show my idea.",
        ),
        `${field}/${choice}: retain written prompts`,
      );
    }
    assert.match(
      nextStudentMaterials(lesson, "increase").checklist.join(" "),
      /writ/i,
    );
  }
  assert.equal(
    isOralStudentTask({
      ...retell,
      mainActivity:
        "Retell the supplied sequence aloud, pointing to each picture.",
    }),
    true,
    "an oral retell stays oral",
  );
});

test("apparatus capacities and drawing dimensions do not become evaporation evidence", () => {
  const evaporation = {
    ...base,
    contentObjective:
      "Students will explain evaporation using observations from a drawing.",
    languageObjective: "Explain the visible change using because.",
    exitTicket: "Explain one detail from the drawing.",
  };
  const withoutReadings = [
    "Use a 50 mL glass beaker as a prop; explain only the supplied puddle drawing.",
    "Use a 50 mL clear plastic beaker as a prop; explain only the supplied puddle drawing.",
    "Draw a 2 cm arrow from the puddle to the air to show water vapor.",
    "Record observations about the drawing and use a 50 mL glass beaker as a prop.",
    "Use supplied volume readings; draw a 2 cm arrow to show the change.",
    "Measure the water in a 50 mL glass beaker tomorrow; today explain the drawing.",
  ];
  for (const mainActivity of withoutReadings) {
    const lesson = { ...evaporation, mainActivity };
    assert.ok(
      studentPrintPrompts(lesson).checklist.includes(
        "Use a detail as evidence.",
      ),
      mainActivity,
    );
    for (const choice of ["fade", "hold", "increase"]) {
      assert.ok(
        !nextStudentMaterials(lesson, choice).checklist.some((line) =>
          /measurement/i.test(line),
        ),
        `${choice}: ${mainActivity}`,
      );
    }
  }
  for (const mainActivity of [
    "Supplied volume readings: 60 mL at the start and 40 mL after two days.",
    "Recorded water-level measurements: 6 cm before sunshine and 4 cm after sunshine.",
    "Measured remaining volume: 40 mL. Explain the change from the supplied drawing.",
  ]) {
    assert.ok(
      studentPrintPrompts({ ...evaporation, mainActivity }).checklist.includes(
        "Use a measurement as evidence.",
      ),
      mainActivity,
    );
  }
});
