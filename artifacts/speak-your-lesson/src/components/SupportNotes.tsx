import type { LessonPlan } from "@workspace/api-client-react";
import { Check, ChevronDown, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LessonPlanText } from "./LessonPlanText";
import { judgmentLabel, supportReasons } from "@/lib/lesson-presentation";
import {
  SCAFFOLD_ALTERNATIVES,
  type PlanningDiagnosis,
} from "@/lib/planning-diagnosis";

const fields = [
  ["learningGoal", "Lesson goal"],
  ["languageDemand", "Language students will use"],
  ["likelyBarrier", "What may need support"],
  ["chosenScaffold", "Suggested teacher move"],
  ["evidenceToGather", "What to listen for"],
  ["studentOwnedWork", "What students still choose"],
  ["fadeWhen", "When to fade support"],
  ["changeOrIncreaseWhen", "When to add or change support"],
] as const;

export function SupportNotes({
  lesson,
  diagnosis,
  isEditing,
  onToggleEditing,
  onChange,
}: {
  lesson: LessonPlan;
  diagnosis: PlanningDiagnosis;
  isEditing: boolean;
  onToggleEditing: () => void;
  onChange: (changes: Partial<PlanningDiagnosis>) => void;
}) {
  const reasons = supportReasons(lesson, diagnosis);
  return (
    <div data-testid="planning-diagnosis">
      {reasons.length > 0 ? (
        <ul className="lesson-result-reasons">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : (
        <p>{judgmentLabel(diagnosis)}</p>
      )}
      <details className="lesson-result-support-notes">
        <summary>
          Full support notes <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <div>
          {reasons.length > 0 && (
            <p className="lesson-result-hint">{judgmentLabel(diagnosis)}</p>
          )}
          {diagnosis.classroomEvidence?.trim() && (
            <div>
              <h3>Classroom observations</h3>
              <p>{diagnosis.classroomEvidence}</p>
            </div>
          )}
          <Button type="button" variant="outline" onClick={onToggleEditing}>
            {isEditing ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Pencil size={16} aria-hidden="true" />
            )}
            {isEditing ? "Done" : "Edit support notes"}
          </Button>
          {fields
            .filter(([key]) => isEditing || diagnosis[key]?.trim())
            .map(([key, label]) => (
              <div key={key}>
                <h3>{label}</h3>
                {isEditing ? (
                  <Textarea
                    value={diagnosis[key] ?? ""}
                    onChange={(event) =>
                      onChange({ [key]: event.target.value })
                    }
                    aria-label={`Edit ${label.toLowerCase()}`}
                    className="min-h-24"
                  />
                ) : (
                  <LessonPlanText
                    text={diagnosis[key] || ""}
                    headingLevel={4}
                  />
                )}
              </div>
            ))}
          <details>
            <summary>
              Other support options <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <div className="lesson-result-alternatives">
              {SCAFFOLD_ALTERNATIVES.map((option) => {
                const selected = diagnosis.selectedAlternativeIds.includes(
                  option.id,
                );
                return (
                  <Button
                    key={option.id}
                    type="button"
                    variant="outline"
                    aria-pressed={selected}
                    onClick={() =>
                      onChange({
                        selectedAlternativeIds: selected
                          ? diagnosis.selectedAlternativeIds.filter(
                              (id) => id !== option.id,
                            )
                          : [...diagnosis.selectedAlternativeIds, option.id],
                      })
                    }
                  >
                    <span>
                      <span>{option.title}</span>
                      <span className="lesson-result-alternative-detail">
                        {option.detail}
                      </span>
                    </span>
                    {selected && <Check size={16} aria-hidden="true" />}
                  </Button>
                );
              })}
            </div>
          </details>
        </div>
      </details>
    </div>
  );
}
