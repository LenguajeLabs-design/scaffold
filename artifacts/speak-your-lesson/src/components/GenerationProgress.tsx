import { useEffect, useState } from "react";
import { ClipboardList, Languages, Pencil, Route } from "lucide-react";

type GenerationProgressMode = "lesson" | "support";

interface GenerationProgressProps {
  mode?: GenerationProgressMode;
}

interface ProgressStage {
  label: string;
  detail: string;
}

const progressContent: Record<
  GenerationProgressMode,
  { title: string; description: string; stages: ProgressStage[] }
> = {
  lesson: {
    title: "Turning your lesson moment into a useful next step",
    description:
      "Scaffold is keeping the learning goal and student task in view while it prepares something you can review and adapt.",
    stages: [
      {
        label: "Find the teaching point",
        detail: "Starting with the learning goal.",
      },
      {
        label: "Match support to the task",
        detail: "Connecting the language move to what students need to do.",
      },
      {
        label: "Make it ready to try",
        detail: "Preparing a teacher move and student-facing language support.",
      },
    ],
  },
  support: {
    title: "Turning the classroom moment into a quick support",
    description:
      "Scaffold is keeping the student task in view while it prepares a small support you can review and use right away.",
    stages: [
      {
        label: "Read the moment",
        detail: "Looking for the teaching point and language barrier.",
      },
      {
        label: "Match support to the task",
        detail: "Connecting the language move to what students need to do.",
      },
      {
        label: "Prepare a move to try",
        detail: "Making the support practical, visible, and easy to adapt.",
      },
    ],
  },
};

export function GenerationProgress({
  mode = "lesson",
}: GenerationProgressProps) {
  const content = progressContent[mode];
  const [activeStage, setActiveStage] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveStage((current) =>
        Math.min(current + 1, content.stages.length - 1),
      );
    }, 2200);

    return () => window.clearInterval(timer);
  }, [content.stages.length]);

  return (
    <section
      className={`generation-progress${mode === "support" ? " generation-progress--support" : ""}`}
      aria-labelledby="generation-progress-heading"
      aria-busy="true"
      aria-live="polite"
      data-testid="generation-progress"
    >
      <div className="generation-progress__main">
        <p className="planner-kicker">
          {mode === "lesson"
            ? "Step 2 of 3 · Prepare your support"
            : "Preparing your support"}
        </p>
        <h2 id="generation-progress-heading">{content.title}</h2>
        <p className="generation-progress__description">
          {content.description}
        </p>
        <div className="generation-progress__track" aria-hidden="true">
          <span />
        </div>
        <ol className="generation-progress__stages" aria-hidden="true">
          {content.stages.map((stage, index) => (
            <li key={stage.label} data-active={index === activeStage}>
              {stage.label}
            </li>
          ))}
        </ol>
        <p className="generation-progress__detail">
          <strong>{content.stages[activeStage].detail}</strong>
          Your notes stay here while this runs.
        </p>
      </div>
      {mode === "lesson" && (
        <div className="generation-progress__includes">
          <h3>Your plan includes</h3>
          <ul>
            {[
              { label: "Lesson goal", color: "goal", Icon: Pencil },
              {
                label: "Language objective",
                color: "language",
                Icon: Languages,
              },
              {
                label: "Sentence frames and vocabulary",
                color: "materials",
                Icon: ClipboardList,
              },
              {
                label: "Teacher moves and lesson flow",
                color: "flow",
                Icon: Route,
              },
            ].map(({ label, color, Icon }) => (
              <li key={color}>
                <span
                  className={`generation-plan-icon generation-plan-icon--${color}`}
                >
                  <Icon size={18} aria-hidden="true" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
