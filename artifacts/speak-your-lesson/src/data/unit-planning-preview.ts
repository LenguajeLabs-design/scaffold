// Fictional, general-planning examples. These are not approved curriculum profiles.
export type EvidencePattern = "rehearse" | "fade" | "revisit" | "gather";

export const unitPhases = [
  {
    id: "field",
    name: "Build the field",
    fullName: "Building the Field",
    description: "Investigate, talk, and build knowledge worth writing about.",
    language:
      "Name the relationship between sunlight, shade, and surface warmth.",
    watch:
      "Students explain observations using the shared investigation, rather than guessing.",
    resource: "Shared observations, sketches, and home-language notes",
  },
  {
    id: "explore",
    name: "Explore the language",
    fullName: "Exploring the Language of a Text Type",
    description: "Read together to notice how an explanation works.",
    language:
      "Connect the text’s organization and causal language to its purpose.",
    watch:
      "Students explain how a writer connects a cause and an effect, and why it helps the reader.",
    resource: "A mentor explanation and a co-created language chart",
  },
  {
    id: "joint",
    name: "Construct together",
    fullName: "Joint Construction",
    description: "Negotiate ideas and wording while the teacher scribes.",
    language: "Build a connected explanation from shared evidence.",
    watch:
      "More students contribute, compare, and explain choices of meaning and wording.",
    resource: "Shared evidence, a parallel example, and agreed criteria",
  },
  {
    id: "independent",
    name: "Author a new explanation",
    fullName: "Independent Construction",
    description:
      "Apply the learning with less, differentiated teacher support.",
    language: "Choose an organization and language that explain a new example.",
    watch:
      "Students make and explain their own decisions, with the kind of help recorded.",
    resource: "Student-selected notes, language chart, and focused conferences",
  },
  {
    id: "reflect",
    name: "Review, reflect & revise",
    fullName: "Review, Reflect & Revise",
    description: "Use shared criteria to make the explanation more effective.",
    language:
      "Evaluate and revise the clarity of the explanation for its audience.",
    watch:
      "Students identify a meaningful change and explain how it improves the text.",
    resource:
      "The same success criteria, peer dialogue, and the student’s draft",
  },
] as const;

export interface PreviewLesson {
  id: number;
  phase: (typeof unitPhases)[number]["id"];
  title: string;
  minutes: number;
  focus: string;
  language: string;
  task: string;
  teacher: string;
  student: string;
  ownership: string;
  evidence: string;
  fade: string;
  adjust: string;
}

export const previewLessons: PreviewLesson[] = [
  {
    id: 1,
    phase: "field",
    title: "Notice what shade changes",
    minutes: 35,
    focus:
      "Build a shared understanding of sunlight, shade, and surface warmth.",
    language:
      "Describe an observation and begin explaining what might account for it.",
    task: "Compare the same type of surface in sun and shade using teacher-provided observations or a safe, supervised investigation.",
    teacher:
      "Invite predictions and explanations in students’ available languages. Record what was observed separately from what students think caused it.",
    student:
      "Discuss, sketch, label, and compare observations with a partner. Offer a possible explanation and a question to investigate.",
    ownership:
      "Students choose which observation to discuss and propose their own explanation.",
    evidence:
      "Listen for a distinction between shade blocking some sunlight and shade itself being a source of cold.",
    fade: "Reduce picture prompts when students explain the observation using the shared evidence.",
    adjust:
      "If the cause remains unclear, revisit the observation and represent how sunlight reaches the surface.",
  },
  {
    id: 2,
    phase: "field",
    title: "Turn observations into evidence",
    minutes: 35,
    focus:
      "Choose observations that help explain a difference in surface warmth.",
    language:
      "Distinguish an observation from an explanation and connect a relevant detail to an idea.",
    task: "Sort shared notes into observations, possible explanations, and questions that still need investigation.",
    teacher:
      "Ask which observation supports an idea and what it cannot yet tell us. Make the limits of the evidence visible.",
    student:
      "Compare notes, justify a choice of evidence, and revise a possible explanation with a partner.",
    ownership:
      "Students select evidence and decide whether it supports their idea.",
    evidence:
      "Record whether students choose a relevant observation and explain its relationship to their idea.",
    fade: "Remove the sorting headings when students can distinguish observations and explanations themselves.",
    adjust:
      "If evidence is chosen by appearance alone, compare two examples and discuss which actually helps explain the relationship.",
  },
  {
    id: 3,
    phase: "explore",
    title: "Read like explanation writers",
    minutes: 35,
    focus: "Explore how a text explains why something happens for a reader.",
    language:
      "Notice the explanation’s purpose, broad organization, and links between ideas.",
    task: "Read the sample explanation together. Discuss what each part helps a younger reader understand.",
    teacher:
      "Invite students to reconstruct the explanation and justify its order. Ask what becomes unclear when a causal link is removed.",
    student:
      "Compare possible orders, discuss the writer’s choices, and begin co-creating useful success criteria.",
    ownership:
      "Students propose and defend interpretations of how the text works.",
    evidence:
      "Listen for explanations of purpose and organization, rather than only feature naming.",
    fade: "Reduce section prompts when students explain how the parts build a connected account.",
    adjust:
      "If students only identify words, return to a short passage and discuss the meaning the language creates.",
  },
  {
    id: 4,
    phase: "explore",
    title: "Make cause and effect visible",
    minutes: 35,
    focus: "Investigate how language makes a causal relationship clear.",
    language:
      "Compare ways of connecting a cause and an effect, including because and as a result.",
    task: "Compare two versions of a short mentor-text segment and discuss which makes the relationship clearer.",
    teacher:
      "Ask students to explain what each connection means. Record several possible phrasings and link them to the shared science observations.",
    student:
      "Discuss, rearrange, and test language choices. Explain which choice conveys the intended relationship.",
    ownership:
      "Students choose and justify wording; there is more than one acceptable sentence.",
    evidence:
      "Notice whether students explain the causal relationship and why a particular connection fits.",
    fade: "Reduce the connector choices when students propose and explain their own.",
    adjust:
      "If students choose connectors without understanding the cause, return to the observation before adding more language support.",
  },
  {
    id: 5,
    phase: "joint",
    title: "Build an explanation together",
    minutes: 35,
    focus:
      "Turn shared observations into a connected explanation for a younger reader.",
    language:
      "Negotiate how to connect a cause, its effect, and the supporting observation.",
    task: "Jointly compose a short explanation about a shaded bench as a parallel example. Students will later choose another playground location for their own text.",
    teacher:
      "Give partners time to propose ideas and wording. Scribe their contributions, compare alternatives, and ask what each wording helps the reader understand.",
    student:
      "Offer explanations, negotiate wording, reread, and revise the shared text using the agreed criteria.",
    ownership:
      "Students supply and negotiate meaning and wording. Their later choice of location, evidence, and phrasing remains their own.",
    evidence:
      "Record whose contributions explain a relationship, which prompts were needed, and whether participation extends beyond the most vocal students.",
    fade: "Replace a full oral prompt with the shared criteria when students initiate and justify causal links.",
    adjust:
      "If students echo the scribed text, jointly rehearse a shorter parallel example and invite alternative meanings and phrasings.",
  },
  {
    id: 6,
    phase: "independent",
    title: "Explain a place you choose",
    minutes: 40,
    focus:
      "Author a new explanation using the content and language learning from the unit.",
    language:
      "Organize a connected explanation and choose precise causal language for an audience.",
    task: "Choose a different playground location and compose an explanation for younger readers, using the shared observations and criteria.",
    teacher:
      "First check evidence of content understanding, mentor-text awareness, and contributions during joint construction. Offer focused conferences while leaving decisions with the writer.",
    student:
      "Plan, compose, and consult useful co-created resources. Explain a content or language decision during a brief conference.",
    ownership:
      "Students choose the location, evidence, organization, and wording of their explanation.",
    evidence:
      "Look at the depth of explanation, the appropriateness of connections, and the amount and kind of prompting required.",
    fade: "Make the language chart optional when students choose and explain effective connections without prompting.",
    adjust:
      "If preparation is missing, revisit the closest gap through content exploration, mentor-text discussion, or joint rehearsal.",
  },
  {
    id: 7,
    phase: "reflect",
    title: "Read through your audience’s eyes",
    minutes: 35,
    focus:
      "Evaluate whether the explanation helps a younger reader understand why.",
    language:
      "Give focused feedback about meaning, organization, and a consequential language choice.",
    task: "Use the shared criteria to discuss a draft with a partner and select one meaningful revision.",
    teacher:
      "Prompt readers to point to evidence in the text. Ask the writer to choose and explain a revision priority.",
    student:
      "Read, discuss, give specific feedback, and decide which change would most help the audience.",
    ownership: "The writer evaluates the feedback and decides what to revise.",
    evidence:
      "Record whether students explain a revision’s effect on meaning, rather than only correcting conventions.",
    fade: "Reduce conference prompts when students use the shared criteria to identify a meaningful change.",
    adjust:
      "If feedback is general praise or proofreading only, discuss one short passage using a single shared criterion.",
  },
  {
    id: 8,
    phase: "reflect",
    title: "Revise and explain your choices",
    minutes: 35,
    focus:
      "Improve the explanation and reflect on growing control as a writer.",
    language:
      "Explain how a revision makes content and causal relationships clearer.",
    task: "Revise the explanation and describe one change that helps its intended reader.",
    teacher:
      "Confer about the writer’s decisions. Record independent strengths and the resources or prompts still being used.",
    student:
      "Revise, reread for the audience, and explain a meaningful choice in the final text.",
    ownership:
      "Students retain authorship and decide how to respond to the criteria and feedback.",
    evidence:
      "Compare the explanation and reflection with earlier work, including the amount and type of support.",
    fade: "Carry forward optional resources when students use them intentionally without teacher prompting.",
    adjust:
      "Record a specific content or language need to revisit in a future, teacher-reviewed unit.",
  },
];

export const evidencePatterns: {
  id: EvidencePattern;
  label: string;
  short: string;
}[] = [
  {
    id: "rehearse",
    label: "Ideas are clear; connecting them still needs rehearsal",
    short: "Rehearse the connection",
  },
  {
    id: "fade",
    label: "Preparation is evident; students are making their own choices",
    short: "Try less support",
  },
  {
    id: "revisit",
    label: "The underlying content relationship is still unclear",
    short: "Revisit the content",
  },
  {
    id: "gather",
    label: "I need more evidence before deciding",
    short: "Gather evidence first",
  },
];

export const nextMoves: Record<
  EvidencePattern,
  {
    title: string;
    phase: string;
    lessonId: number;
    why: string;
    teacher: string;
    student: string;
    ownership: string;
    fade: string;
    adjust: string;
    watch: string;
  }
> = {
  rehearse: {
    title: "Rehearse the explanation together",
    phase: "Joint Construction",
    lessonId: 5,
    why: "The selected observation pattern points to a gap between having ideas and connecting them in a text. Check that the notes support this interpretation.",
    teacher:
      "Jointly compose a short, parallel explanation. Ask partners for meanings and wording; scribe, compare alternatives, and make causal choices explicit.",
    student:
      "Propose and negotiate connections, explain choices, and revise the shared text.",
    ownership:
      "Students contribute meanings and wording. They keep the evidence, location, and phrasing decisions for their later text.",
    fade: "Reduce the oral prompt when students initiate a causal link and explain why it fits.",
    adjust:
      "If students copy or echo, rehearse a smaller parallel example. If the cause is unclear, revisit the content.",
    watch:
      "Who connects the ideas, which prompts help, and whether students can explain their wording.",
  },
  fade: {
    title: "Offer a new writing task with lighter support",
    phase: "Independent Construction",
    lessonId: 6,
    why: "This pattern assumes evidence of content knowledge, mentor-text awareness, and meaningful contributions during joint construction. Confirm all three in the notes before proceeding.",
    teacher:
      "Offer a related task with a new student-chosen example. Keep shared criteria and reference tools available, then confer only where evidence shows a need.",
    student:
      "Choose evidence, organize an explanation, and explain their content and language decisions.",
    ownership:
      "The writer selects the example, ideas, organization, and wording. Independence may include purposeful peer dialogue.",
    fade: "Make the language chart optional when students independently choose and explain causal connections.",
    adjust:
      "If a student needs wording supplied, restore focused joint rehearsal for that part rather than supplying the final text.",
    watch:
      "Which decisions students make themselves and the kind of prompting still required.",
  },
  revisit: {
    title: "Revisit what shade changes",
    phase: "Building the Field",
    lessonId: 1,
    why: "A language frame would not resolve an unclear causal relationship. The selected pattern suggests checking the content understanding first.",
    teacher:
      "Return to a shared observation of the same surface in sun and shade. Use a sketch to discuss how shade blocks some direct sunlight from reaching it.",
    student:
      "Discuss, sketch, and explain the relationship using their available languages and shared evidence.",
    ownership:
      "Students propose and test explanations, choose evidence, and revise their own thinking.",
    fade: "Reduce picture prompts when students explain the relationship with reference to an observation.",
    adjust:
      "If uncertainty remains, gather another comparable observation and discuss what it does and does not show.",
    watch:
      "Whether students distinguish an observation from a causal explanation.",
  },
  gather: {
    title: "Listen before choosing the next support",
    phase: "Evidence gathering",
    lessonId: 5,
    why: "There is not enough evidence to judge the barrier or readiness. This example is an observation move, not a readiness judgment.",
    teacher:
      "Invite each partner to explain one shared observation and say why it occurred. Listen without supplying a sentence frame first.",
    student:
      "Explain through talk, a sketch, home-language resources, or a combination. Then discuss one possible written connection.",
    ownership:
      "Students choose how to represent and explain their understanding; the teacher records what support was needed.",
    fade: "Decide whether any support is needed after observing what students can already do.",
    adjust:
      "Use the new evidence to distinguish a content gap, a text-awareness gap, or a need for joint rehearsal.",
    watch:
      "The meaning students communicate, the language resources they use, and what changes when a prompt is added.",
  },
};

export interface PreviewState {
  title: string;
  goal: string;
  task: string;
  criteria: string[];
  framework: string;
  taughtIds: number[];
  nextPattern: EvidencePattern;
  hasAppliedMove: boolean;
  reflection: { lessonId: number; note: string; pattern: EvidencePattern };
}

export const defaultPreviewState: PreviewState = {
  title: "Why does shade make a difference?",
  goal: "Explain how shade can change surface warmth, using observations and clear causal relationships.",
  task: "Write an explanation for younger readers about a playground location you choose. Help them understand why shade makes a difference, using the shared investigation as evidence.",
  criteria: [
    "Explain the relationship accurately, using a relevant observation.",
    "Organize ideas so a reader can follow how and why.",
    "Choose language that makes causal connections clear.",
  ],
  framework: "School’s own framework",
  taughtIds: [1, 2, 3, 4],
  nextPattern: "rehearse",
  hasAppliedMove: false,
  reflection: {
    lessonId: 4,
    note: "Students explained the sunlight–shade relationship orally and discussed causal choices in the mentor text. In a short writing rehearsal, some listed observations without connecting the cause and effect.",
    pattern: "rehearse",
  },
};
