import { SaveAccountUnitBody } from "./generated/api";
import { z } from "zod";

const base = SaveAccountUnitBody.shape.pathway;
export const pathwayStages = base.shape.stages.element.shape.id.options;
export const pathwayFunctions = base.shape.functions.element.options;
export const pathwayRoutines =
  base.shape.routines.element.shape.routine.options;
export const pathwayGenres = base.shape.genre.shape.type.options;
export const pathwaySubtypes = {
  explanation: ["sequential", "causal", "cyclical"],
  report: ["descriptive", "informational"],
  recount: ["personal", "historical"],
  procedure: ["instructional"],
  narrative: ["personal", "imaginative"],
  argument: ["one position", "multiple positions"],
} as const;
export const PATHWAY_WRITING_READINESS = "Before independent writing, check content knowledge, target-text understanding, language awareness and supported rehearsal. If any is unclear, gather evidence and keep supported practice.";

/** OpenAPI supplies the shape and bounds. These checks cover relationships
 * within it (Orval does not enforce integer or uniqueItems constraints). */
export const languagePathwaySchema = base.superRefine((p, ctx) => {
  const issue = (message: string, path: (string | number)[]) =>
    ctx.addIssue({ code: "custom", message, path });
  if (!p.title.trim() || !p.gradeLevel.trim())
    issue("Add a title and grade.", ["title"]);
  if (!Number.isInteger(p.weeks))
    issue("Choose a whole number of weeks.", ["weeks"]);
  const weeks = (values: number[], path: (string | number)[]) => {
    if (
      new Set(values).size !== values.length ||
      values.some((w) => !Number.isInteger(w) || w > p.weeks)
    ) {
      issue("Choose each week once, within the unit's weeks.", path);
    }
  };
  p.stages.forEach((stage, i) => {
    if (stage.id !== pathwayStages[i])
      issue("Keep the five stages in order.", ["stages", i, "id"]);
    weeks(stage.weeks, ["stages", i, "weeks"]);
  });
  p.topics?.forEach((topic, i) => {
    weeks(topic.weeks, ["topics", i, "weeks"]);
    if (!topic.title.trim() || topic.words.some((w) => !w.trim()))
      issue("Give each topic a title and use nonempty words.", ["topics", i]);
  });
  const words = p.wordBank.map((w) => w.word.trim().toLowerCase());
  if (words.some((w) => !w) || new Set(words).size !== words.length)
    issue("Introduce each core word only once.", ["wordBank"]);
  if (new Set(p.functions).size !== p.functions.length)
    issue("Choose each language function once.", ["functions"]);
  if (new Set(p.routines.map((r) => r.routine)).size !== p.routines.length)
    issue("Choose different routines.", ["routines"]);
  const subtypes: readonly string[] = pathwaySubtypes[p.genre.type];
  if (p.genre.subtype && !subtypes.includes(p.genre.subtype))
    issue("Choose a subtype for this text type.", ["genre", "subtype"]);
});
export type PathwayData = z.infer<typeof languagePathwaySchema>;
