import { getCanonicalUnitProfile } from "./canonical-unit-profiles";

export const CANONICAL_GUIDE_SOURCES = {
  plannerRules: "Scaffold instructional planning rules",
  supportFramework: "Scaffold Language Support Level framework",
  grades1To2: "Scaffold Grades 1–2 planning profile",
  grades3To5: "Scaffold Grades 3–5 planning profile",
  grades6To8: "Scaffold Grades 6–8 planning profile",
  grades9To10: "Scaffold Grades 9–10 planning profile",
  grades11To12: "Scaffold Grades 11–12 planning profile",
} as const;

const PLANNER_RULES = `
Purpose:
- Turn teacher notes into practical, original instructional support for multilingual learners.
- Keep students connected to grade-level thinking and meaningful participation.
- Match support to the language work of the task, not to a label alone.
- Grade sets the intellectual demand, examples and tone; language support level sets how much language help is given. At Intensive or High support in Grades 6–12, simplify the language, not the ideas: keep age-appropriate content, examples and tone, and never use childish themes, imagery or reading-level texts below the students' age.
- Never infer student readiness from grade or support level alone.
- Prefer one useful support over a pile of disconnected accommodations.
- Plan for gradual release as students demonstrate more independent access.

Support framework:
- Ask: How much language support does this learner need for this task right now?
- Consider listening, speaking, reading, and writing separately.
- Use observation and student work to adjust support; do not make assessment or placement decisions.
- Use Scaffold's six Language Support Levels as an instructional planning lens, not as a diagnosis or score.

Useful supports include visuals, modeling, vocabulary support, sentence frames, oral rehearsal, chunked directions, partner structures, examples, translation options, differentiated participation, and gradual release.

Privacy and safety:
- Never request student names, records, diagnoses, family documents, passports, or medical details.
- Keep examples generic unless safe, non-identifying context is provided.
`.trim();

const SUPPORT_LEVELS = `
Scaffold Language Support Levels:
1. Intensive language support — make the task visible and participatory through modeling, visuals, gestures, translated or bilingual resources when available, and supported response choices.
2. High language support — combine clear models, selected vocabulary, chunked directions, partner rehearsal, and short response frames.
3. Moderate language support — provide a model and a few reusable language tools while students explain, discuss, read, or write more of the response themselves.
4. Targeted language support — identify the specific language move that is blocking access and offer a focused prompt, example, organizer, or revision cue.
5. Light language support — keep a small reference such as a word bank, checklist, or discussion stem available while students manage most of the task independently.
6. Independent access — invite students to select, adapt, and monitor the language resources they need, with optional teacher feedback.

These levels describe the amount and type of instructional support for a particular task. They do not describe a student's identity, diagnose ability, certify proficiency, or determine placement.
The selected level is a starting point. Explicit evidence that students already perform the task independently overrides its generic supports: fade the demonstrated support now, and reintroduce only what a new observed difficulty requires.
`.trim();

const GRADE_BAND_GUIDES = [
  { min: 1, max: 2, source: CANONICAL_GUIDE_SOURCES.grades1To2, text: "Grades 1–2: notice patterns, sequence events, and explain concrete ideas through talk, images and emerging text; build vocabulary, simple sentences and connections between spoken and written meaning." },
  { min: 3, max: 5, source: CANONICAL_GUIDE_SOURCES.grades3To5, text: "Grades 3–5: explain ideas, use evidence, compare information, manage academic vocabulary, and participate in organized discussion and writing; develop reasoning, organize multi-part responses, use evidence intentionally, compare perspectives, and revise for clarity and precision." },
  { min: 6, max: 8, source: CANONICAL_GUIDE_SOURCES.grades6To8, text: "Grades 6–8: investigate systems, classify using criteria, compare explanations and justify claims; interpret disciplinary texts, connect evidence to reasoning, and organize precise spoken and written explanations." },
  { min: 9, max: 10, source: CANONICAL_GUIDE_SOURCES.grades9To10, text: "Grades 9–10: analyze interacting causes, evaluate sources and models, and defend interpretations; use disciplinary vocabulary, qualify claims, synthesize evidence, and sustain coherent discussion and extended writing." },
  { min: 11, max: 12, source: CANONICAL_GUIDE_SOURCES.grades11To12, text: "Grades 11–12: evaluate competing theories, synthesize complex evidence and construct nuanced arguments; read critically across sources, express uncertainty precisely, and adapt disciplinary language, structure and register to audience and purpose." },
];

function getGradeGuide(gradeLevel: string) {
  const grade = Number(gradeLevel.match(/^Grade (\d+)$/)?.[1]);
  return GRADE_BAND_GUIDES.find(({ min, max }) => grade >= min && grade <= max);
}
export function getCanonicalPlannerRulesText(): string { return PLANNER_RULES; }
export function getCanonicalLessonContext(gradeLevel: string, languageSupportLevel: string, topic: string, notes: string, unitProfile?: string): string {
  const unit = getCanonicalUnitProfile(gradeLevel, topic, notes, unitProfile);
  const guide = getGradeGuide(gradeLevel);
  return [
    "Scaffold source material (product guidance, not an approved unit curriculum profile):",
    `Source: ${CANONICAL_GUIDE_SOURCES.plannerRules}`, PLANNER_RULES,
    `Source: ${CANONICAL_GUIDE_SOURCES.supportFramework}`, SUPPORT_LEVELS,
    guide ? `Source: ${guide.source}` : "",
    guide?.text, unit ?? "", `Current Language Support Level: ${languageSupportLevel}`,
  ].filter(Boolean).join("\n");
}
export function getCanonicalCopilotContext(gradeLevel: string, languageSupportLevel: string): string {
  return ["Scaffold source material:", PLANNER_RULES, SUPPORT_LEVELS, getGradeGuide(gradeLevel)?.text, `Current Language Support Level: ${languageSupportLevel}`].filter(Boolean).join("\n");
}
