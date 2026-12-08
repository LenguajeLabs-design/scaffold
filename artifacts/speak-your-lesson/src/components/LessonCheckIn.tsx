import { useEffect, useState } from "react";
import type { LessonPlan } from "@workspace/api-client-react";
import { ClipboardCheck, ChevronDown, Printer } from "lucide-react";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { StudentPage } from "./StudentPage";
import {
  observations,
  supportChoices,
  supportChoice,
  nextStudentMaterials,
} from "@/lib/lesson-check-in";
import {
  localPlanningDate,
  type PlanCheckIn,
  type SupportChoice,
} from "@/lib/plan-settings";
import "./lesson-check-in.css";

export function LessonCheckIn({
  lesson,
  checkIn,
  onSave,
  onPrint,
}: {
  lesson: LessonPlan;
  checkIn?: PlanCheckIn;
  onSave: (checkIn: PlanCheckIn) => void;
  onPrint: (choice: SupportChoice) => void;
}) {
  const [observation, setObservation] = useState<
    (typeof observations)[number] | null
  >(null);
  const [choice, setChoice] = useState<SupportChoice | undefined>(
    checkIn?.choice,
  );
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (!observation) setChoice(checkIn?.choice);
  }, [checkIn?.choice, observation]);
  const selected = choice && supportChoice(choice);
  const materials = choice && nextStudentMaterials(lesson, choice);
  return (
    <details
      className="lesson-result-detail lesson-check-in"
      id="plan-check-in"
    >
      <summary>
        <h2>
          <ClipboardCheck size={22} aria-hidden="true" />
          How did it go?
        </h2>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className="lesson-result-detail__body">
        {checkIn && (
          <p className="lesson-check-in-saved">
            Last planning choice: {supportChoice(checkIn.choice).label} ·{" "}
            {checkIn.date}
          </p>
        )}
        <fieldset className="lesson-check-in-observations">
          <legend>
            Think about the students you were watching. What did you notice?
          </legend>
          {observations.map((item) => (
            <label key={item.id}>
              <input
                type="radio"
                name="lesson-observation"
                checked={observation?.id === item.id}
                onChange={() => {
                  setObservation(item);
                  setChoice(item.choice);
                }}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>
        <p className="lesson-check-in-note">
          This is a quick note for your planning, not an assessment.
        </p>
        {observation && (
          <div className="lesson-check-in-suggestion" role="status">
            <strong>
              Suggested: {supportChoice(observation.choice).label} support
            </strong>
            <p>{observation.why}</p>
          </div>
        )}
        {(observation || checkIn) && (
          <>
            <fieldset className="lesson-check-in-actions">
              <legend>Your choice for the next lesson</legend>
              <div>
                {supportChoices.map((item) => (
                  <label key={item.choice}>
                    <input
                      type="radio"
                      name="next-support-choice"
                      checked={choice === item.choice}
                      onChange={() => setChoice(item.choice)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {selected && (
              <div>
                <p>{selected.why}</p>
                <p className="lesson-check-in-preparation">
                  <strong>Try next:</strong> {selected.preparation}
                </p>
              </div>
            )}
            <Button
              type="button"
              onClick={() => {
                if (!choice) return;
                onSave({ choice, date: localPlanningDate() });
                setPreview(true);
              }}
            >
              Save choice and preview student page
            </Button>
            <p className="lesson-check-in-note">
              Only your final support choice and date are saved. Your original
              plan and student page stay available.
            </p>
          </>
        )}
      </div>
      <Dialog open={preview} onOpenChange={setPreview}>
        <DialogContent className="lesson-check-in-dialog print:hidden">
          <DialogHeader>
            <DialogTitle>Next-lesson student page</DialogTitle>
            <DialogDescription>
              {selected?.label} support · Review this one-page version before
              printing. The lesson goal stays the same.
            </DialogDescription>
          </DialogHeader>
          {choice && materials && (
            <>
              <p className="text-sm">
                {materials.frames.length} of{" "}
                {lesson.sentenceFrames.filter((f) => f.trim()).length} frames ·{" "}
                {materials.words.length} of{" "}
                {lesson.keyVocabulary.filter((w) => w.trim()).length} words.
                Complete materials remain in the original student page.
              </p>
              <div className="check-in-preview">
                <StudentPage
                  lesson={lesson}
                  nextLessonChoice={choice}
                  preview
                />
              </div>
              <Button
                type="button"
                onClick={() => {
                  setPreview(false);
                  onPrint(choice);
                }}
              >
                <Printer size={18} aria-hidden="true" />
                Print next student page
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </details>
  );
}
