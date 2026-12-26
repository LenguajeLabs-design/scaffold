import assert from "node:assert/strict";

export function checkStudentChecklists(helpers, sample) {
  const base = { ...sample, instructionalReasoning: undefined, teacherNotes: "", keyVocabulary: ["first", "then", "because"], sentenceFrames: ["My idea is ____ because ____."], scaffoldPlan: "Rehearse an idea and point to the supplied picture.", exitTicket: "Say or show one idea.", warmUp: "Look closely at the supplied picture." };
  const fixtures = [
    { id: "grade-1-oral-retell", gradeLevel: "Grade 1", oral: true, lesson: { ...base,
      title: "Fictional oral retell",
      contentObjective: "Students will orally retell a three-part fictional event using pictures.",
      languageObjective: "Say first, then and finally while retelling.",
      mainActivity: "Retell the supplied picture sequence aloud, pointing to each event.",
    } },
    { id: "grade-4-partner-talk", gradeLevel: "Grade 4", oral: true, lesson: { ...base,
      title: "Fictional habitat partner talk",
      contentObjective: "Students will discuss how two fictional habitats differ with a partner.",
      languageObjective: "Explain a comparison orally using because.",
      mainActivity: "Partners take turns explaining a difference and pointing to the supplied habitat pictures.",
    } },
    { id: "grade-4-drawing-evaporation", gradeLevel: "Grade 4", oral: false, lesson: { ...base,
      title: "Fictional evaporation drawing",
      contentObjective: "Students will explain evaporation using observations from a drawing.",
      languageObjective: "Explain what the drawing shows using because.",
      mainActivity: "Use only the supplied drawing of a puddle before and after sunshine. Point to visible changes; no water-level readings are supplied.",
    } },
  ];
  const failures = [];
  for (const { id, lesson, oral } of fixtures) {
    const checklist = helpers.studentPrintPrompts(lesson).checklist;
    if (oral) {
      if (checklist.some(line => /\b(?:read my sentence|writ(?:e|ing|ten))\b/i.test(line))) failures.push(`${id}: written-sentence prompt in oral checklist`);
      for (const choice of ["fade", "hold", "increase"]) {
        if (helpers.nextStudentMaterials(lesson, choice).checklist.some(line => /\b(?:read my sentence|writ(?:e|ing|ten))\b/i.test(line))) failures.push(`${id}/${choice}: writing prompt in oral next page`);
      }
    } else if (checklist.some(line => /measurement/i.test(line))) failures.push(`${id}: measurement prompt without measurements`);
  }
  assert.deepEqual(failures, [], "student prompts must fit the supplied task");
  const drawing = fixtures[2].lesson;
  const hasMeasurement = lesson => helpers.studentPrintPrompts(lesson).checklist.includes("Use a measurement as evidence.");
  assert.equal(hasMeasurement({ ...drawing, mainActivity: "Supplied volume readings: 60 mL at the start and 40 mL after two days." }), true, "supplied measurements support a measurement prompt");
  assert.equal(hasMeasurement({ ...drawing, contentObjective: "Students will explain evaporation using observations and measurements." }), false, "measurement wording alone is not supplied data");
  assert.equal(hasMeasurement({ ...drawing, mainActivity: "Observe a puddle drawing for 5 minutes." }), false, "task duration is not a water measurement");
  assert.equal(hasMeasurement({ ...drawing, mainActivity: "Observe evaporation using a 50 mL beaker and draw what happens." }), false, "apparatus capacity is not an observed measurement");
  assert.deepEqual(helpers.studentPrintPrompts({ ...base, contentObjective: "Students will write an explanation of a process.", languageObjective: "Write using because." }).checklist, ["Use a frame if it helps.", "Choose words that express my idea.", "Read my sentence and check the meaning."], "the existing written-task checklist stays intact");
  return fixtures;
}
