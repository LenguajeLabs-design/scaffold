import { useEffect, useRef } from "react";
import { ArrowDown, ChevronRight, ClipboardCheck } from "lucide-react";
import { Button } from "./ui/button";
import { trackFunnelEvent } from "@/lib/analytics";
import { observations, supportChoice } from "@/lib/lesson-check-in";
import type { SupportChoice } from "@/lib/plan-settings";
import { carriedSummary, type LessonObservation } from "@/lib/welcome-back";
import "./welcome-back.css";

export interface CarriedLesson {
  planId: string;
  choice: SupportChoice;
  observation?: LessonObservation;
  note: string;
}

let viewTracked = false;

export function WelcomeBack({
  title,
  savedChoice,
  carried,
  onAnswer,
  onChangeAnswer,
  onContinue,
  onOpenPlan,
  onDismiss,
}: {
  title: string;
  savedChoice?: SupportChoice;
  carried: CarriedLesson | null;
  onAnswer: (choice: SupportChoice, observation?: LessonObservation) => void;
  onChangeAnswer: () => void;
  onContinue: () => void;
  onOpenPlan: () => void;
  onDismiss: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const answered = Boolean(carried);
  const previouslyAnswered = useRef(answered);

  useEffect(() => {
    if (viewTracked) return;
    viewTracked = true;
    trackFunnelEvent("welcome_back_viewed", "planner");
  }, []);
  useEffect(() => {
    if (previouslyAnswered.current === answered) return;
    previouslyAnswered.current = answered;
    // The tapped button is gone, so keep keyboard and screen reader users here.
    heading.current?.focus();
  }, [answered]);

  if (carried) {
    const summary = carriedSummary(carried.choice, carried.observation);
    return (
      <section
        className="welcome-back"
        aria-labelledby="welcome-back-heading"
        data-testid="welcome-back"
      >
        <h2 id="welcome-back-heading" ref={heading} tabIndex={-1}>
          <ClipboardCheck size={22} aria-hidden="true" />
          Your next lesson starts from here
        </h2>
        <p>
          <strong>Suggested: {summary.label} support.</strong> {summary.why}
        </p>
        <p className="welcome-back-note">
          Your grade and support choice are filled in, and we added a note about
          last time. Read it over and change anything.
        </p>
        <div className="welcome-back-actions">
          <Button type="button" onClick={onContinue}>
            Plan the next lesson
            <ArrowDown size={18} aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" onClick={onChangeAnswer}>
            Change my answer
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section
      className="welcome-back"
      aria-labelledby="welcome-back-heading"
      data-testid="welcome-back"
    >
      <h2 id="welcome-back-heading" ref={heading} tabIndex={-1}>
        <ClipboardCheck size={22} aria-hidden="true" />
        How did your last lesson go?
      </h2>
      <p className="welcome-back-title">{title}</p>
      {savedChoice && (
        <div className="welcome-back-saved">
          <p>
            Last time you chose{" "}
            <strong>{supportChoice(savedChoice).label} support</strong> for the
            next lesson.
          </p>
          <Button type="button" onClick={() => onAnswer(savedChoice)}>
            Start from that choice
          </Button>
        </div>
      )}
      <p id="welcome-back-question">
        Think about the students you were watching. What did you notice?
      </p>
      <ul className="welcome-back-answers" aria-labelledby="welcome-back-question">
        {observations.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onAnswer(item.choice, item)}>
              <span>{item.label}</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <p className="welcome-back-note">
        This is a quick note for your planning, not an assessment.
      </p>
      <div className="welcome-back-actions">
        <Button type="button" variant="ghost" onClick={onOpenPlan}>
          I haven't taught it yet
        </Button>
        <Button type="button" variant="ghost" onClick={onDismiss}>
          Plan something else
        </Button>
      </div>
    </section>
  );
}
