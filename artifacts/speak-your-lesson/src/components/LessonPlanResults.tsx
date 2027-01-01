import { timingForPlan } from "@/lib/plan-settings";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LessonPlan } from "@workspace/api-client-react";
import {
  ArrowRight,
  Check,
  ClipboardList,
  ClipboardCheck,
  Lightbulb,
  Languages,
  Route,
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Printer,
  Share2,
  UserRoundPlus,
} from "lucide-react";
import { suggestLessonTiming, type LessonTiming } from "@/lib/lesson-timing";
import { printStages } from "@/lib/lesson-print-presentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { RichText } from "@/components/RichText";
import type { SharedPlanSnapshot } from "@/lib/shared-plan";
import type { PlanningDiagnosis } from "@/lib/planning-diagnosis";
import {
  expectationMismatch,
  lessonQuickGuide,
  lessonSupportLabels,
} from "@/lib/lesson-presentation";
import { LessonPlanText } from "./LessonPlanText";
import { LessonXray } from "./LessonXray";
import { readLessonXray } from "@/lib/lesson-xray";
import { HomeLanguageBridge } from "./HomeLanguageBridge";
import "./lesson-plan-results.css";
import { linguaflowCreateUrl } from "@/lib/linguaflow-link";
import linguaflowMark from "@/assets/images/linguaflow-mark.png";
import { trackFunnelEvent } from "@/lib/analytics";

function SupportingDetail({
  title,
  isEditing,
  children,
  id,
  defaultOpen = false,
  icon,
}: {
  title: string;
  isEditing: boolean;
  children: ReactNode;
  id?: string;
  defaultOpen?: boolean;
  icon?: ReactNode;
}) {
  return (
    <details
      id={id}
      className="lesson-result-detail"
      open={isEditing || defaultOpen || undefined}
    >
      <summary>
        <h2>
          {icon}
          {title}
        </h2>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className="lesson-result-detail__body">{children}</div>
    </details>
  );
}

export function LessonPlanResults({
  displayed,
  onUpdateTiming,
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
  onPrintStudent,
  onNewPlan,
  onSaveSharedCopy,
  rationale,
  checkIn,
  surveyPrompt,
}: {
  displayed: SharedPlanSnapshot;
  onUpdateTiming: (timing?: LessonTiming) => void;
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
  onPrint: (trigger: HTMLButtonElement) => void;
  onPrintStudent: () => void;
  onNewPlan: () => void;
  onSaveSharedCopy: () => void;
  rationale: ReactNode;
  checkIn?: ReactNode;
  surveyPrompt?: ReactNode;
}) {
  const { lesson } = displayed;
  const timing = timingForPlan(displayed);
  const [lengthDraft, setLengthDraft] = useState(timing ? String(timing.lessonLength) : "");
  useEffect(() => { setLengthDraft(timingForPlan(displayed)?.lessonLength.toString() || ""); }, [lesson, timing?.lessonLength]);
  const validLength = !lengthDraft || (/^\d+$/.test(lengthDraft) && Number(lengthDraft) >= 1 && Number(lengthDraft) <= 1440);
  const actionsSlot = useRef<HTMLDivElement>(null);
  const lessonHeading = useRef<HTMLHeadingElement>(null);
  const objectiveEditor = useRef<HTMLTextAreaElement>(null);
  const focusObjectiveAfterEditing = useRef(false);
  const [linguaflowTopic, setLinguaflowTopic] = useState<string | null>(null);
  const [actionsDocked, setActionsDocked] = useState(false);
  useEffect(() => {
    const heading = lessonHeading.current;
    const results = heading?.closest(".lesson-results");
    // Do not steal focus if a teacher has already used a newly shown control.
    if (!results?.contains(document.activeElement) &&
        !document.querySelector('[role="dialog"],[role="alertdialog"]')) {
      heading?.focus({ preventScroll: true });
    }
  }, []);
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
      const footer = document.querySelector("footer");
      const active = document.activeElement;
      // CSS hides docked actions during check-in interaction. Keep their
      // docking state stable too: moving the toolbar back into normal flow
      // can shift a radio between pointer-down and pointer-up.
      if (active instanceof HTMLElement && results.contains(active) && active.closest(".lesson-check-in")) return;
      const focusedResult = active instanceof HTMLElement &&
        results.contains(active) && !slot.contains(active)
          ? active.getBoundingClientRect()
          : null;
      // A toolbar appearing on focus must not intercept the pending click.
      const toolbarHeight = slot.firstElementChild?.getBoundingClientRect().height || 0;
      const wouldCoverFocus = focusedResult &&
        focusedResult.bottom > window.innerHeight - toolbarHeight - 24 &&
        focusedResult.top < window.innerHeight;
      const fitsDockedActions = window.innerWidth - 24 >=
        16 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      const dock =
        fitsDockedActions &&
        slot.getBoundingClientRect().bottom < 0 &&
        results.getBoundingClientRect().bottom > 160 &&
        !wouldCoverFocus &&
        (!footer || footer.getBoundingClientRect().top >= window.innerHeight);
      // Hold the toolbar's full height while it is docked, so the page doesn't
      // jump and move a button between press and release.
      const isDocked = slot.firstElementChild?.getAttribute("data-docked") === "true";
      if (!dock) slot.style.minHeight = "";
      else if (!isDocked) slot.style.minHeight = `${slot.getBoundingClientRect().height}px`;
      setActionsDocked(dock);
    };
    const schedule = () => {
      if (!scheduled) scheduled = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("focusin", measure);
    window.addEventListener("focusout", schedule);
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(results);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("focusin", measure);
      window.removeEventListener("focusout", schedule);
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
  ) {
    if (!lesson[key]?.trim() && !isEditing) return null;
    return (
      <div
        className="lesson-result-field"
        data-field={key}
        data-testid={key === "contentObjective" ? "lesson-goal" : undefined}
      >
        <div className="lesson-result-field__heading">
          <h3>
            {key === "contentObjective" && (
              <Pencil size={18} aria-hidden="true" />
            )}
            {key === "languageObjective" && (
              <Languages size={18} aria-hidden="true" />
            )}
            {label}
          </h3>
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
          <RichText text={lesson[key] || ""} />
        )}
      </div>
    );
  }

  return (
    <>
      <header className="lesson-result-header">
        <p className="planner-kicker">Step 3 of 3 · Check and print</p>
        <div className="lesson-result-meta">
          <span>{displayed.gradeLevel}</span>
          <span>
            {lessonSupportLabels[displayed.languageSupportLevel] ||
              "Language support"}{" "}
            for this task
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
        <h1 ref={lessonHeading} tabIndex={-1}>
          {lesson.title || "Lesson plan"}
        </h1>
        {isEditing && (
          <Input
            value={lesson.title}
            onChange={(event) => onUpdateLesson({ title: event.target.value })}
            aria-label="Edit lesson title"
            className="min-h-12 text-xl font-semibold"
          />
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
          <Button type="button" variant="outline" onClick={(event) => onPrint(event.currentTarget)}>
            <Printer size={16} aria-hidden="true" /> Print teacher plan
          </Button>
          {surveyPrompt}
        </div>
      </div>

      {printStages.some(({key}) => lesson[key]?.trim()) && <div className="lesson-result-timing">
        <label htmlFor="lesson-length">Lesson length <span>(minutes, optional)</span></label>
        <Input id="lesson-length" type="number" min="1" max="1440" step="1" inputMode="numeric" value={lengthDraft} aria-invalid={!validLength} aria-describedby="lesson-length-help" onChange={(event) => {
          const value = event.target.value;
          setLengthDraft(value);
          if (!value) onUpdateTiming(undefined);
          else if (/^\d+$/.test(value) && Number(value)>=1 && Number(value)<=1440) onUpdateTiming(suggestLessonTiming(Number(value), lesson));
          else onUpdateTiming(undefined);
        }} />
        <p id="lesson-length-help">{validLength ? "Leave blank to print no schedule. Add a length to suggest step times, then adjust them in Print. Times are saved with this plan in this browser." : "Enter whole minutes from 1 to 1440, or leave blank."}</p>
      </div>}

      {isEditing && (
        <p role="status" className="lesson-result-edit-notice">
          {savedId
            ? "Edit the plan below. Changes save automatically in this browser."
            : "Edit the sample below. Copy or share your changes to keep them."}
        </p>
      )}

      <section
        id="plan-supports"
        className="lesson-result-materials"
        aria-labelledby="student-materials-heading"
        data-testid="student-materials"
      >
        <div className="lesson-result-materials-heading">
          <h2 id="student-materials-heading">
            <ClipboardList size={23} aria-hidden="true" />
            Student materials
          </h2>
          <Button
            type="button"
            onClick={onPrintStudent}
            disabled={
              !lesson.sentenceFrames.some((value) => value.trim()) &&
              !lesson.keyVocabulary.some((value) => value.trim()) &&
              !readLessonXray(lesson.lessonXray)?.moves.some(move =>
                move.printables.includes("checklist") || move.printables.includes("writing_lines"))
            }
          >
            <Printer size={18} aria-hidden="true" />
            Print student page
          </Button>
        </div>
        <div className="lesson-result-field">
          <div className="lesson-result-field__heading">
            <h3>Sentence frames</h3>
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
            <p>Add a frame in Edit plan if students need a language cue.</p>
          )}
        </div>
        <div className="lesson-result-field">
          <div className="lesson-result-field__heading">
            <h3>Key vocabulary</h3>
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
            <p>Add key words in Edit plan if students need a word bank.</p>
          )}
        </div>
        {!isEditing && (
          <div
            className="lesson-result-field print:hidden"
            data-testid="mentor-text-link"
          >
            <button
              type="button"
              className="lesson-result-linguaflow text-left"
              onClick={() => setLinguaflowTopic((displayed.topic.trim() || "Lesson support").slice(0, 160))}
            >
              <span className="lesson-result-linguaflow__mark" aria-hidden="true">
                <img src={linguaflowMark} alt="" width={40} height={40} />
              </span>
              <span className="lesson-result-linguaflow__body">
                <span className="lesson-result-linguaflow__kicker">Next: model the language</span>
                <span className="lesson-result-linguaflow__title">Write a model text in LinguaFlow</span>
                <span className="lesson-result-linguaflow__text">
                  Grade, topic and key words come filled in. It opens in a new
                  tab, so this plan stays here.
                </span>
              </span>
              <span className="lesson-result-linguaflow__go" aria-hidden="true">
                <ArrowRight size={22} />
              </span>
              <span className="sr-only"> (opens in a new tab)</span>
            </button>
            <Dialog open={linguaflowTopic !== null} onOpenChange={open => { if (!open) setLinguaflowTopic(null); }}>
              <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Check the topic for LinguaFlow</DialogTitle>
                  <DialogDescription>Confirm or replace this topic. Older plans may have filled it from class notes. Only the grade, this topic and the key words go in the link.</DialogDescription>
                </DialogHeader>
                <label htmlFor="linguaflow-topic">Topic for LinguaFlow</label>
                <Input id="linguaflow-topic" maxLength={160} value={linguaflowTopic ?? ""} onChange={event => setLinguaflowTopic(event.target.value)} />
                <p className="text-sm">Topic in the link: {linguaflowTopic?.trim() || "Lesson support"}</p>
                <DialogFooter>
                  <Button type="button" variant="ghost" onClick={() => setLinguaflowTopic(null)}>Cancel</Button>
                  <Button asChild><a href={linguaflowCreateUrl({ gradeLevel: displayed.gradeLevel, topic: linguaflowTopic?.trim() || "Lesson support", keyVocabulary: lesson.keyVocabulary })} target="_blank" rel="noopener noreferrer" onClick={() => { trackFunnelEvent("mentor_text_link_clicked", "planner"); setLinguaflowTopic(null); }}>Open LinguaFlow</a></Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}
        <HomeLanguageBridge
          key={`${savedId || lesson.title}:${displayed.gradeLevel}:${displayed.languageSupportLevel}:${lesson.studentMaterialsLanguage}:${lesson.contentObjective}:${lesson.keyVocabulary.join("|")}`}
          lesson={lesson} gradeLevel={displayed.gradeLevel} supportLevel={displayed.languageSupportLevel}
          readOnly={isSharedPlan && !savedId}
          onAdd={homeLanguageBridge => onUpdateLesson({ homeLanguageBridge })}
        />
      </section>

      <LessonXray value={lesson.lessonXray} isEditing={isEditing} onChange={lessonXray => onUpdateLesson({ lessonXray })} onCopy={text => onCopy("lesson-xray", text)} copied={copiedSection === "lesson-xray"} />

      <p className="lesson-result-print-tip">Print tip: turn off your browser’s <strong>Headers and footers</strong> to remove automatic dates and web addresses.</p>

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

      <nav className="lesson-result-jumps" aria-label="Lesson plan sections">
        <a href="#plan-overview">Lesson goals</a>
        <a href="#lesson-flow">Lesson flow</a>
        {(guide.watch || hasFadingGuidance || diagnosis.studentOwnedWork) && (
          <a href="#plan-assessment">Listen and adjust</a>
        )}
        <a href="#plan-rationale">Why this support fits</a>
      </nav>

      <SupportingDetail
        title="Lesson goal and language objective"
        isEditing={isEditing}
        id="plan-overview"
        defaultOpen
        icon={<Pencil size={22} aria-hidden="true" />}
      >
        {field("contentObjective", "Lesson goal")}
        {field("languageObjective", "Language objective")}
        {(lesson.integratedUnitGoal !== lesson.contentObjective ||
          lesson.languageFunctionObjective ||
          lesson.languageFeatureObjective ||
          isEditing) && (
          <details className="lesson-result-support-notes">
            <summary>
              More lesson context
              <ChevronDown size={18} aria-hidden="true" />
            </summary>
            <div>
              {(lesson.integratedUnitGoal !== lesson.contentObjective ||
                isEditing) &&
                field("integratedUnitGoal", "Unit goal")}
              {field("languageFunctionObjective", "Language students will use")}
              {field("languageFeatureObjective", "Language patterns")}
            </div>
          </details>
        )}
      </SupportingDetail>

      <section
        id="lesson-flow"
        className="lesson-result-flow"
        aria-labelledby="lesson-flow-heading"
      >
        <h2 id="lesson-flow-heading">
          <Route size={24} aria-hidden="true" />
          Lesson flow
        </h2>
        <section
          className="lesson-result-first"
          aria-labelledby="lesson-first-heading"
          data-testid="first-teaching-move"
        >
          <h3 id="lesson-first-heading">Try this first</h3>
          <LessonPlanText text={firstMove} headingLevel={4} />
          {frame && (
            <div
              className="lesson-result-frame"
              data-testid="recommended-frame"
            >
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
                if (supports instanceof HTMLDetailsElement)
                  supports.open = true;
              }}
            >
              Choose a sentence frame
            </a>
          )}
        </section>

        <ol role="list">
          {steps.map(({ label, copyLabel, field: key }, index) => (
            <li key={key}>
              <span className="lesson-result-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <div className="lesson-result-step-content">
                <div className="lesson-result-field__heading">
                  <h3>{label}</h3>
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
                  <LessonPlanText text={lesson[key]} headingLevel={4} />
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {(guide.watch || hasFadingGuidance || diagnosis.studentOwnedWork) && (
        <section
          id="plan-assessment"
          className="lesson-result-watch"
          aria-labelledby="lesson-watch-heading"
          data-testid="evidence-to-watch"
        >
          <h2 id="lesson-watch-heading">
            <ClipboardCheck size={24} aria-hidden="true" />
            What to listen for and when to fade
          </h2>
          {guide.watch && (
            <div>
              <h3>Listen for</h3>
              <LessonPlanText text={guide.watch} headingLevel={4} />
            </div>
          )}
          {lesson.formativeAssessment?.trim() &&
            lesson.formativeAssessment !== guide.watch && (
              <details className="lesson-result-support-notes">
                <summary>
                  More ways to check understanding
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div>
                  {field("formativeAssessment", "Check for understanding")}
                </div>
              </details>
            )}
          {guide.fade && (
            <div>
              <h3>When to fade support</h3>
              <LessonPlanText text={guide.fade} headingLevel={4} />
            </div>
          )}
          {field("scaffoldFadingPlan", "Fade toward independence")}
          {guide.change && (
            <div>
              <h3>When to add or change support</h3>
              <LessonPlanText text={guide.change} headingLevel={4} />
            </div>
          )}
          {diagnosis.studentOwnedWork && (
            <div>
              <h3>What students still choose</h3>
              <LessonPlanText
                text={diagnosis.studentOwnedWork}
                headingLevel={4}
              />
            </div>
          )}
          {isEditing &&
            (!lesson.formativeAssessment ||
              lesson.formativeAssessment === guide.watch) &&
            field("formativeAssessment", "Check for understanding")}
        </section>
      )}

      {checkIn}

      {(lesson.scaffoldPlan?.trim() ||
        lesson.teacherNotes?.trim() ||
        isEditing) && (
        <SupportingDetail
          title="Full teaching support and notes"
          icon={<ClipboardList size={20} aria-hidden="true" />}
          isEditing={isEditing}
        >
          {field("scaffoldPlan", "Teaching support")}
          {field("teacherNotes", "Teacher notes")}
        </SupportingDetail>
      )}

      <SupportingDetail
        title="Why this support fits"
        isEditing={false}
        id="plan-rationale"
        icon={<Lightbulb size={22} aria-hidden="true" />}
      >
        {rationale}
      </SupportingDetail>

      <div role="status" aria-live="polite" className="sr-only">
        {copiedSection ? "Copied to clipboard" : ""}
      </div>
      <div role="status" className="sr-only">
        {surveyPrompt ? "A short survey about Scaffold is available with the plan actions." : ""}
      </div>
      <Button
        type="button"
        variant="ghost"
        onClick={onNewPlan}
        className="lesson-result-new-plan"
      >
        <Plus size={16} aria-hidden="true" /> {isDemo ? "Plan my own lesson" : "New plan"}
      </Button>
    </>
  );
}
