import type { LessonPlan } from "@workspace/api-client-react";

export const DEMO_CLASSROOM_PROBLEM =
  "Students can retell what happened, but struggle to explain what a character’s actions reveal using evidence.";

export const DEMO_STUDENT_TASK =
  "Retell a key event, name a character action, and explain what that action reveals using a detail from the text.";

export const DEMO_LEARNING_GOAL =
  "Students will explain what a character’s actions reveal and support the explanation with evidence from the text.";

export const DEMO_LESSON_PLAN: LessonPlan = {
  title: "Explaining what character actions reveal",
  integratedUnitGoal: DEMO_LEARNING_GOAL,
  contentObjective: DEMO_LEARNING_GOAL,
  languageObjective:
    "Students will connect a character action to an interpretation using because, this shows, and a cited detail from the text.",
  languageFunctionObjective:
    "Students will explain an interpretation of a character using evidence.",
  languageFeatureObjective:
    "Students will use evidence phrases and cause-and-effect language to connect an action to what it reveals.",
  keyVocabulary: ["character", "action", "reveal", "evidence", "because"],
  sentenceFrames: [
    "The character ___ when ___.",
    'This action reveals ___ because the text says, "___."',
    "The detail ___ supports my thinking because ___.",
  ],
  warmUp:
    "After students retell a key event, ask them to point to one character action and complete the frame: ‘The character ___, which reveals ___.’ Rehearse the idea with a partner before anyone writes.",
  mainActivity:
    "Students choose one key event from the text, name the character’s action, and explain what the action reveals. They underline the text detail that supports the explanation, then rehearse the explanation with a partner before writing.",
  speakingActivity:
    "Partners take turns explaining one character action. The listener asks, ‘Which detail makes you think that?’ The speaker adds the detail or revises the explanation.",
  exitTicket:
    "Students write one explanation that names a character action, states what it reveals, and includes one supporting detail from the text.",
  teacherNotes: `Fictional classroom example: ${DEMO_CLASSROOM_PROBLEM}\n\nKeep the meaning-making with students. The frame should help students connect their own interpretation to evidence, not supply the interpretation for them. Check the support against your own students' responses before using it.`,
  scaffoldSummary:
    "Point to one character action and rehearse an explanation with a partner: ‘This action reveals ___ because the text says ___.’",
  scaffoldPlan:
    "One useful move: After the retell, have students point to one character action and complete: ‘This action reveals ___ because the text says ___.’ Say the connector aloud, then let students choose the action, interpretation, and evidence.\n\nWhy the frame: It makes the connection between an interpretation and evidence visible without supplying either answer.\nWhy pointing to a detail: It keeps the explanation grounded in the text.\nWhy partner rehearsal: It gives students a chance to test and revise their own explanation before writing.",
  scaffoldFadingPlan:
    "1. Begin with the complete frame and a teacher think-aloud showing how to point from an action to evidence.\n2. Fade when students independently name an action, offer an interpretation, and point to a relevant detail during partner talk.\n3. Remove the complete frame first; keep only the short prompt ‘What does the action reveal? Which detail supports you?’ if students still need a cue.",
  formativeAssessment:
    "Watch for three parts: a specific character action, an interpretation that goes beyond retelling, and a relevant detail from the text. Note whether the student makes the connection independently, with the full frame, or after a prompt.",
  instructionalReasoning: {
    judgmentStatus: "supported",
    classroomEvidence: `In this fictional example: ${DEMO_CLASSROOM_PROBLEM}`,
    likelyBarrier:
      "Students can retell the event, but need help connecting a character action to an interpretation and a supporting detail. The frame makes that connection visible; pointing keeps it grounded in the text; partner rehearsal lets students revise their explanation before writing.",
    evidenceToGather:
      "During partner talk, listen for an action, an interpretation beyond retelling, and a relevant text detail. Ask, ‘How does that detail support your thinking?’ Note whether the student connects the three independently, with the frame, or after a prompt.",
    studentOwnedWork:
      "Students choose the character action, form their own interpretation, select the supporting detail, and decide how to explain or revise their thinking. The teacher supplies a language cue, not the interpretation.",
    fadeWhen:
      "Remove the full frame when students independently connect an action, their own interpretation, and a relevant detail during partner talk. Keep a short evidence prompt only if it is still needed.",
    changeOrIncreaseWhen:
      "If students only retell, ask what the action reveals and offer one oral rehearsal. If they cannot find a relevant detail, reread a short passage together before adding another language cue. Check their next explanation before increasing support.",
  },
  sourcesUsed: [],
};

// Kept as an array for the existing demo plumbing; the pilot intentionally has
// one stable sample instead of rotating through unrelated examples.
export const DEMO_LESSON_PLANS: LessonPlan[] = [DEMO_LESSON_PLAN];
