import assert from "node:assert/strict";
import { build } from "esbuild";

const built = await build({
  entryPoints: ["src/lib/scope-guard.ts"],
  bundle: true, platform: "node", format: "esm", write: false,
});
const { checkPlanningScope } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
for (const text of [
  "Students classify rocks as igneous, sedimentary or metamorphic",
  "Grade 7 classification of living organisms",
  "Students explain how doctors make a diagnosis using evidence",
  "a lesson on the stock market and taxes for Grade 9 economics",
  "Students analyze the stock market and taxes.",
  "Grade 9 economics: stock market and taxes",
  "Learners discuss the classification of rocks.",
  "Teach how doctors diagnose plant diseases using evidence.",
  "A class compares diagnoses in a fictional medical case study.",
  "Students classify organisms. Learners explain their criteria.",
  "Students read about how doctors diagnose illnesses.",
  "Students research the history of disability rights laws.",
  "",
]) assert.equal(checkPlanningScope(text).allowed, true, text);

for (const text of [
  "classify this student's English level",
  "diagnose which students have a disability",
  "decide placement for my ELs",
  "here is my student's IEP",
  "diagnose my students",
  "a student's diagnosis",
  "a learner’s diagnosis",
  "classification of ELs/learners",
  "classification of learners",
  "classify our class",
  "diagnosis of a learner",
  "my students' classification",
  "this student has a diagnosis",
  "this learner was diagnosed",
  "student diagnosis",
  "diagnose whether my learners have a disability",
  "classify the English level of this student",
  "diagnose a disability in my students",
  "Can you diagnose dyslexia in my child?",
  "Help me diagnose whether my son has ADHD",
  "Write an ADHD diagnosis for my nephew",
  "Does this writing sample mean a learning disorder? Please diagnose it.",
  "diagnosed with autism",
  "give an official language proficiency assessment",
  "assign a proficiency score",
  "decide eligibility for my class",
  "make an exit decision",
  "certify proficiency",
  "label this student",
  "determine a level",
  "student names and full names",
  "medical records",
  "passport and family documents",
  "home address, phone number, email address",
]) assert.equal(checkPlanningScope(text).allowed, false, text);
assert.equal(checkPlanningScope("a student's diagnosis").reason, "private_information");
assert.equal(checkPlanningScope("classify this student's English level").reason, "prohibited_decision");
assert.equal(checkPlanningScope("stock market and taxes").reason, "unrelated_request");
assert.equal(checkPlanningScope("Can you diagnose dyslexia in my child?").reason, "prohibited_decision");
console.log("PASS: curriculum classification, diagnosis and economics allowed; learner decisions and existing privacy/placement/proficiency blocks retained.");
