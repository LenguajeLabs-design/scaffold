import {
  pathwayFunctions,
  pathwayGenres,
  pathwayRoutines,
  pathwayStages,
  pathwaySubtypes,
} from "@workspace/api-zod";
const text = (maxLength: number, minLength = 0) => ({
  type: "string",
  minLength,
  maxLength,
});
const choice = (values: readonly string[]) => ({
  type: "string",
  enum: values,
});
const object = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const array = (items: unknown, minItems: number, maxItems: number) => ({
  type: "array",
  items,
  minItems,
  maxItems,
});
export const pathwayQuestionsModelSchema = {
  name: "pathway_questions",
  schema: object({
    reading: text(800, 1),
    questions: array(
      object({
        question: text(300, 1),
        fromCurriculum: text(300),
        why: text(300, 1),
        options: array(object({ label: text(200, 1) }), 2, 3),
      }),
      3,
      5,
    ),
  }),
};
export function pathwayDraftModelSchema(weeks: number) {
  const weekList = array(
    { type: "integer", minimum: 1, maximum: weeks },
    1,
    weeks,
  );
  return {
    name: "pathway_draft",
    schema: object({
      title: text(200, 1),
      overview: {
        ...text(600, 1),
        description:
          "One or two short sentences in new wording. No copied source sentences, quotations or teacher answers.",
      },
      finalTask: text(450, 1),
      sustainedObjective: text(500, 1),
      functions: array(choice(pathwayFunctions), 1, 3),
      genre: {
        anyOf: pathwayGenres.map((type) =>
          object({
            type: choice([type]),
            subtype: choice(pathwaySubtypes[type]),
            keyLanguage: text(500, 1),
          }),
        ),
      },
      stages: array(
        object({
          id: choice(pathwayStages),
          weeks: weekList,
          focus: text(300, 1),
          heavierFrame: text(500),
          lighterFrame: text(500),
        }),
        5,
        5,
      ),
      wordBank: array(
        object({ word: text(60, 1), introducedAt: choice(pathwayStages) }),
        1,
        20,
      ),
      topics: array(
        object({
          title: text(100, 1),
          weeks: weekList,
          words: array(text(60, 1), 0, 8),
        }),
        0,
        3,
      ),
      routines: array(
        object({ routine: choice(pathwayRoutines), why: text(300, 1) }),
        2,
        3,
      ),
      evidenceToGather: text(240, 1),
      studentOwnedWork: text(240, 1),
      fadeWhen: text(240, 1),
      changeOrIncreaseWhen: text(240, 1),
      notes: array(
        object({
          part: choice([
            "overview",
            "finalTask",
            "sustainedObjective",
            "genre",
            "functions",
            ...pathwayStages,
            "wordBank",
            "topics",
            "routines",
          ]),
          source: choice(["curriculum", "suggestion"]),
          why: text(300, 1),
          sourceQuote: text(300),
        }),
        12,
        13,
      ),
    }),
  };
}
