import { SaveAccountLessonBody } from "@workspace/api-zod";

const schema = SaveAccountLessonBody.shape.planSettings.unwrap();
export type PlanSettings = NonNullable<ReturnType<typeof schema.parse>>;

function knownKeys(value: unknown, keys: string[]) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => keys.includes(key)))
  );
}

/** A bounded settings patch; no free text, model output, or student details. */
export function parsePlanSettings(value: unknown): PlanSettings | undefined {
  if (value === undefined) return undefined;
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error("Invalid plan settings");
  const raw = value as PlanSettings;
  if (
    !knownKeys(raw, ["checkIn", "lessonTimings"]) ||
    !knownKeys(raw.checkIn, ["choice", "date"]) ||
    !knownKeys(raw.lessonTimings, ["lessonLength", "stepMinutes"]) ||
    !knownKeys(raw.lessonTimings?.stepMinutes, [
      "warmUp",
      "mainActivity",
      "speakingActivity",
      "exitTicket",
    ])
  ) {
    throw new Error("Invalid plan settings");
  }
  const { checkIn, lessonTimings } = parsed.data;
  if (
    checkIn &&
    (Number.isNaN(Date.parse(`${checkIn.date}T00:00:00Z`)) ||
      new Date(`${checkIn.date}T00:00:00Z`).toISOString().slice(0, 10) !==
        checkIn.date)
  ) {
    throw new Error("Invalid check-in date");
  }
  if (lessonTimings && !Number.isInteger(lessonTimings.lessonLength)) {
    throw new Error("Invalid lesson length");
  }
  return parsed.data;
}

/** Null/empty legacy settings are omitted, preserving the old response shape. */
export function savedPlanSettings<T extends { planSettings?: unknown }>(
  row: T,
) {
  const { planSettings, ...rest } = row;
  let settings;
  try {
    settings =
      planSettings == null ? undefined : parsePlanSettings(planSettings);
  } catch {
    /* Malformed optional metadata never hides a usable saved plan. */
  }
  return {
    ...rest,
    ...(settings && Object.keys(settings).length
      ? { planSettings: settings }
      : {}),
  };
}
