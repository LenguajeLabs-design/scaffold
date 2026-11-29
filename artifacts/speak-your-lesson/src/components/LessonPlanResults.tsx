import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LessonPlan } from "@workspace/api-client-react";
import {
  Check,
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Printer,
  Share2,
  UserRoundPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RichText } from "@/components/RichText";
import type { SharedPlanSnapshot } from "@/lib/shared-plan";
import type { PlanningDiagnosis } from "@/lib/planning-diagnosis";
import {
  expectationMismatch,
  judgmentLabel,
  lessonQuickGuide,
  lessonSupportLabels,
} from "@/lib/lesson-presentation";
import { LessonPlanText } from "./LessonPlanText";
import "./lesson-plan-results.css";

function SupportingDetail({
  title,
  isEditing,
  children,
  id,
}: {
  title: string;
  isEditing: boolean;
  children: ReactNode;
  id?: string;
}) {
  return (
    <details
      id={id}
      className="lesson-result-detail"
      open={isEditing || undefined}
    >
      <summary>
        <h3>{title}</h3>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className="lesson-result-detail__body">{children}</div>
    </details>
  );
}

export function LessonPlanResults({
  displayed,
  diagnosis,
  isDemo,
  isSharedPlan,
  savedId,
  isEditing,
  copiedSection,
  onCopy,
  onCopyPlan,
  onUpdateLesson,
  onToggleEditing,
  onShare,
  onPrint,
  onNewPlan,
  onSaveSharedCopy,
  rationale,
  sampleDetails,
}: {
  displayed: SharedPlanSnapshot;
  diagnosis: PlanningDiagnosis;
  isDemo: boolean;
  isSharedPlan: boolean;
  savedId: string | null;
  isEditing: boolean;
  copiedSection: string | null;
  onCopy: (section: string, text: string) => void;
  onCopyPlan: () => void;
  onUpdateLesson: (changes: Partial<LessonPlan>) => void;
  onToggleEditing: () => void;
  onShare: () => void;
  onPrint: () => void;
  onNewPlan: () => void;
  onSaveSharedCopy: () => void;
  rationale: ReactNode;
  sampleDetails?: ReactNode;
}) {
  const { lesson } = displayed;
  const actionsSlot = useRef<HTMLDivElement>(null);
  const objectiveEditor = useRef<HTMLTextAreaElement>(null);
  const focusObjectiveAfterEditing = useRef(false);
  const [actionsDocked, setActionsDocked] = useState(false);
  useEffect(() => {
    if (isEditing && focusObjectiveAfterEditing.current) {
      objectiveEditor.current?.focus();
      focusObjectiveAfterEditing.current = false;
    }
  }, [isEditing]);
  useEffect(() => {
    const slot = actionsSlot.current;
    const results = slot?.closest(".lesson-results");
    if (!slot || !results) return;
    let scheduled = 0;
    const measure = () => {
      scheduled = 0;
      setActionsDocked(
        slot.getBoundingClientRect().bottom < 0 &&
          results.getBoundingClientRect().bottom > 160,
      );
    };
    const schedule = () => {
      if (!scheduled) scheduled = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(results);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.cancelAnimationFrame(scheduled);
      resizeObserver.disconnect();
    };
  }, []);
  const guide = lessonQuickGuide(lesson, diagnosis);
  const firstMove = guide.move;
  const frame = guide.frame;
  const mismatch = expectationMismatch(lesson);
  const hasFadingGuidance = Boolean(
    lesson.scaffoldFadingPlan?.trim() ||
    diagnosis.fadeWhen ||
    diagnosis.changeOrIncreaseWhen ||
    isEditing,
  );
  const steps = [
    { label: "Warm-up", copyLabel: "Warm-Up", field: "warmUp" },
    {
      label: "Main activity",
      copyLabel: "Main Activity",
      field: "mainActivity",
    },
    {
      label: "Speaking activity",
      copyLabel: "Speaking Activity",
      field: "speakingActivity",
    },
    { label: "Exit ticket", copyLabel: "Exit Ticket", field: "exitTicket" },
  ] as const;

  function copyButton(
    section: string,
    label: string,
    text: string,
    frameButton = false,
  ) {
    const copied = copiedSection === section;
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="lesson-result-copy"
        aria-label={`Copy ${label}`}
        onClick={() => onCopy(section, text)}
      >
        {copied ? (
          <Check size={16} aria-hidden="true" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
        {copied ? "Copied" : frameButton ? "Copy frame" : "Copy"}
      </Button>
    );
  }

  function field(
    key: keyof Pick<
      LessonPlan,
      | "integratedUnitGoal"
      | "contentObjective"
      | "languageObjective"
      | "languageFunctionObjective"
      | "languageFeatureObjective"
      | "teacherNotes"
      | "scaffoldPlan"
      | "scaffoldFadingPlan"
      | "formativeAssessment"
    >,
    label: string,
    emptyText?: string,
  ) {
    if (!lesson[key]?.trim() && !isEditing && !emptyText) return null;
    return (
      <div className="lesson-result-field">
        <div className="lesson-result-field__heading">
          <h4>{label}</h4>
          {lesson[key]?.trim() && copyButton(key, label, lesson[key])}
        </div>
        {isEditing ? (
          <Textarea
            ref={key === "contentObjective" ? objectiveEditor : undefined}
            value={lesson[key] ?? ""}
            onChange={(event) => onUpdateLesson({ [key]: event.target.value })}
            aria-label={`Edit ${label.toLowerCase()}`}
            className="min-h-28 resize-y"
          />
        ) : (
          <RichText text={lesson[key] || emptyText || ""} />
        )}
      </div>
    );
  }

  return (
    <>
      <div ref={actionsSlot} className="lesson-result-actions-slot">
        <div
          className="lesson-result-actions"
          data-docked={actionsDocked}
          role="group"
          aria-label="Plan actions"
        >
          {isSharedPlan && !savedId ? (
            <Button type="button" variant="outline" onClick={onSaveSharedCopy}>
              <UserRoundPlus size={16} aria-hidden="true" /> Save my copy
            </Button>
          ) : (
            <Button
              type="button"
              variant={isEditing ? "default" : "outline"}
              onClick={onToggleEditing}
            >
              {isEditing ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Pencil size={16} aria-hidden="true" />
              )}
              {isEditing ? "Done" : "Edit plan"}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onCopyPlan}>
            {copiedSection === "full-plan" ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Copy size={16} aria-hidden="true" />
            )}
            {copiedSection === "full-plan" ? "Copied" : "Copy plan"}
          </Button>
          <Button type="button" variant="outline" onClick={onShare}>
            <Share2 size={16} aria-hidden="true" /> Share
          </Button>
          <Button type="button" variant="outline" onClick={onPrint}>
            <Printer size={16} aria-hidden="true" /> Print
          </Button>
        </div>
      </div>

      <header className="lesson-result-header">
        <div className="lesson-result-meta">
          <span>{displayed.gradeLevel}</span>
          <span>
            {lessonSupportLabels[displayed.languageSupportLevel] ||
              "Language support"}{" "}
            for this task · Level {displayed.languageSupportLevel}
          </span>
          {displayed.unitProfile && <span>{displayed.unitProfile}</span>}
          {isSharedPlan ? (
            <span className="lesson-result-tag">Shared plan</span>
          ) : (
            isDemo && (
              <span className="lesson-result-tag">
                Prepared sample · Reading
              </span>
            )
          )}
        </div>
        {isEditing ? (
          <Input
            value={lesson.title}
            onChange={(event) => onUpdateLesson({ title: event.target.value })}
            aria-label="Edit lesson title"
            className="min-h-12 text-xl font-semibold"
          />
        ) : (
          <h2>{lesson.title}</h2>
        )}
        <div
          className="lesson-result-save-state"
          role="status"
          aria-live="polite"
        >
          {isSharedPlan
            ? "Review the plan, then save your own copy before making changes."
            : savedId
              ? isEditing
                ? "Saved automatically in this browser"
                : "Saved to library"
              : "Your lesson plan is ready"}
        </div>
      </header>

      <p className="lesson-result-judgment">
        <strong>Evidence judgment:</strong> {judgmentLabel(diagnosis)}
      </p>

      {mismatch && (
        <aside
          className="lesson-result-review"
          data-testid="expectation-review"
          aria-labelledby="expectation-review-heading"
        >
          <h3 id="expectation-review-heading">Check expected work</h3>
          <p>{mismatch.message}</p>
          <p className="lesson-result-proposal">
            <strong>Proposed drafting goal:</strong> {mismatch.draftingGoal}
          </p>
          {isSharedPlan && !savedId ? (
            <p>Save your own copy before editing the expected work.</p>
          ) : (
            <div className="lesson-result-review-actions">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onUpdateLesson({ contentObjective: mismatch.draftingGoal })
                }
              >
                Use this drafting goal
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  if (isEditing) objectiveEditor.current?.focus();
                  else {
                    focusObjectiveAfterEditing.current = true;
                    onToggleEditing();
                  }
                }}
              >
                Edit expectations
              </Button>
            </div>
          )}
        </aside>
      )}

      {isEditing && (
        <p role="status" className="lesson-result-edit-notice">
          {savedId
            ? "Edit the plan below. Changes save automatically in this browser."
            : "Edit the sample below. Copy or share your changes to keep them."}
        </p>
      )}

      <section
        className="lesson-result-goal"
        aria-labelledby="lesson-goal-heading"
        data-testid="lesson-goal"
      >
        <div className="lesson-result-field__heading">
          <h3 id="lesson-goal-heading">Lesson goal</h3>
          {copyButton("lesson-goal", "lesson goal", guide.goal)}
        </div>
        <p>{guide.goal}</p>
      </section>

      <section
        className="lesson-result-first"
        aria-labelledby="lesson-first-heading"
        data-testid="first-teaching-move"
      >
        <h3 id="lesson-first-heading">Try this first</h3>
        <LessonPlanText text={firstMove} />
        {frame && (
          <div className="lesson-result-frame" data-testid="recommended-frame">
            <p className="lesson-result-frame__label">Sentence frame</p>
            <p className="lesson-result-frame__text">{frame}</p>
            {copyButton("recommended-frame", "frame", frame, true)}
          </div>
        )}
        {!frame && lesson.sentenceFrames.length > 0 && (
          <a
            className="lesson-result-frame-link"
            href="#plan-supports"
            onClick={() => {
              const supports = document.getElementById("plan-supports");
              if (supports instanceof HTMLDetailsElement) supports.open = true;
            }}
          >
            Choose a sentence frame
          </a>
        )}
      </section>

      {(guide.watch || guide.fade || guide.change) && (
        <section
          className="lesson-result-watch"
          aria-labelledby="lesson-watch-heading"
          data-testid="evidence-to-watch"
        >
          <h3 id="lesson-watch-heading">Evidence to watch</h3>
          {guide.watch && (
            <div>
              <h4>Listen for</h4>
              <LessonPlanText text={guide.watch} />
            </div>
          )}
          {guide.fade && (
            <div>
              <h4>Fade when</h4>
              <LessonPlanText text={guide.fade} />
            </div>
          )}
          {guide.change && (
            <div>
              <h4>Change support when</h4>
              <LessonPlanText text={guide.change} />
            </div>
          )}
        </section>
      )}

      <nav className="lesson-result-jumps" aria-label="Lesson plan sections">
        <a href="#lesson-flow">Lesson flow</a>
        {hasFadingGuidance && <a href="#plan-assessment">When to fade</a>}
        <a href="#plan-supports">All frames & vocabulary</a>
      </nav>

      <SupportingDetail
        title="Lesson goal and language objective"
        isEditing={isEditing}
        id="plan-overview"
      >
        {field("integratedUnitGoal", "Integrated unit goal")}
        {field(
          "contentObjective",
          "Content objective",
          "Learning goal not recorded in this saved plan.",
        )}
        {field(
          "languageObjective",
          "Language objective",
          "Language objective not recorded in this saved plan.",
        )}
        {field("languageFunctionObjective", "Language function")}
        {field("languageFeatureObjective", "Language feature")}
      </SupportingDetail>

      <section
        id="lesson-flow"
        className="lesson-result-flow"
        aria-labelledby="lesson-flow-heading"
      >
        <h3 id="lesson-flow-heading">Lesson flow</h3>
        <ol role="list">
          {steps.map(({ label, copyLabel, field: key }, index) => (
            <li key={key}>
              <span className="lesson-result-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <div className="lesson-result-step-content">
                <div className="lesson-result-field__heading">
                  <h4>{label}</h4>
                  {copyButton(
                    `lesson-step-${index + 1}`,
                    label,
                    `${copyLabel}\n${lesson[key]}`,
                  )}
                </div>
                {isEditing ? (
                  <Textarea
                    value={lesson[key]}
                    onChange={(event) =>
                      onUpdateLesson({ [key]: event.target.value })
                    }
                    aria-label={`Edit ${label}`}
                    className="min-h-40 resize-y"
                  />
                ) : (
                  <LessonPlanText text={lesson[key]} />
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {hasFadingGuidance && (
        <section
          id="plan-assessment"
          className="lesson-result-fade"
          aria-labelledby="lesson-fade-heading"
        >
          <h3 id="lesson-fade-heading">When to fade support</h3>
          {diagnosis.fadeWhen && (
            <div className="lesson-result-cue">
              <h4>Fade when</h4>
              <RichText text={diagnosis.fadeWhen} />
            </div>
          )}
          {field("scaffoldFadingPlan", "Fade toward independence")}
          {diagnosis.changeOrIncreaseWhen && (
            <div className="lesson-result-cue">
              <h4>Change or increase support when</h4>
              <RichText text={diagnosis.changeOrIncreaseWhen} />
            </div>
          )}
        </section>
      )}

      {(lesson.formativeAssessment?.trim() || isEditing) && (
        <SupportingDetail title="What to listen for" isEditing={isEditing}>
          {field("formativeAssessment", "Check for understanding")}
        </SupportingDetail>
      )}

      <SupportingDetail
        title="Sentence frames and vocabulary"
        isEditing={isEditing}
        id="plan-supports"
      >
        <div className="lesson-result-field">
          <div className="lesson-result-field__heading">
            <h4>Sentence frames</h4>
            {!!lesson.sentenceFrames.length &&
              copyButton(
                "sentence-frames",
                "sentence frames",
                lesson.sentenceFrames
                  .map((value, index) => `${index + 1}. ${value}`)
                  .join("\n"),
              )}
          </div>
          {isEditing ? (
            <>
              <p className="lesson-result-hint">
                Enter one sentence frame per line.
              </p>
              <Textarea
                aria-label="Edit sentence frames"
                value={lesson.sentenceFrames.join("\n")}
                onChange={(event) =>
                  onUpdateLesson({
                    sentenceFrames: event.target.value.split("\n"),
                  })
                }
                className="min-h-32"
              />
            </>
          ) : lesson.sentenceFrames.length ? (
            <ol className="lesson-result-all-frames">
              {lesson.sentenceFrames.map((value, index) => (
                <li key={index}>{value}</li>
              ))}
            </ol>
          ) : (
            <p>No sentence frames recorded in this plan.</p>
          )}
        </div>
        <div className="lesson-result-field">
          <div className="lesson-result-field__heading">
            <h4>Key vocabulary</h4>
            {!!lesson.keyVocabulary.length &&
              copyButton(
                "vocabulary",
                "key vocabulary",
                lesson.keyVocabulary.join(", "),
              )}
          </div>
          {isEditing ? (
            <>
              <p className="lesson-result-hint">
                Enter one word or phrase per line.
              </p>
              <Textarea
                aria-label="Edit key vocabulary"
                value={lesson.keyVocabulary.join("\n")}
                onChange={(event) =>
                  onUpdateLesson({
                    keyVocabulary: event.target.value.split("\n"),
                  })
                }
                className="min-h-32"
              />
            </>
          ) : lesson.keyVocabulary.length ? (
            <ul className="lesson-result-vocabulary">
              {lesson.keyVocabulary.map((value, index) => (
                <li key={index}>{value}</li>
              ))}
            </ul>
          ) : (
            <p>No vocabulary recorded in this plan.</p>
          )}
        </div>
      </SupportingDetail>

      <SupportingDetail title="Why this support fits" isEditing={false}>
        {rationale}
        {sampleDetails}
      </SupportingDetail>

      {(lesson.scaffoldPlan?.trim() ||
        lesson.teacherNotes?.trim() ||
        isEditing) && (
        <SupportingDetail
          title="Full teaching support and notes"
          isEditing={isEditing}
        >
          {field("scaffoldPlan", "Scaffold plan")}
          {field("teacherNotes", "Teacher notes")}
        </SupportingDetail>
      )}

      <div role="status" aria-live="polite" className="sr-only">
        {copiedSection ? "Copied to clipboard" : ""}
      </div>
      <Button
        type="button"
        variant="ghost"
        onClick={onNewPlan}
        className="lesson-result-new-plan"
      >
        <Plus size={16} aria-hidden="true" /> New plan
      </Button>
    </>
  );
}
