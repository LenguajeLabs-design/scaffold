import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  Compass,
  Eye,
  FileText,
  Flag,
  Languages,
  Layers3,
  Leaf,
  Lightbulb,
  ListTree,
  MessageCircle,
  Pencil,
  Printer,
  RotateCcw,
  Sprout,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  defaultPreviewState,
  evidencePatterns,
  nextMoves,
  previewLessons,
  unitPhases,
  type EvidencePattern,
  type PreviewState,
} from "@/data/unit-planning-preview";
import "./unit-planning-preview.css";

type View = "overview" | "journey" | "lesson" | "evidence";
const storageKey = "scaffold-unit-concept-v1";
const frameworkOptions = [
  "School’s own framework",
  "Bell Foundation",
  "WIDA",
  "No framework selected",
];
const views = [
  { id: "overview" as const, label: "Unit overview", icon: Compass },
  { id: "journey" as const, label: "Language journey", icon: ListTree },
  { id: "lesson" as const, label: "Lesson focus", icon: BookOpen },
  { id: "evidence" as const, label: "Evidence & next steps", icon: Eye },
];

function isPattern(value: unknown): value is EvidencePattern {
  return evidencePatterns.some((pattern) => pattern.id === value);
}

function readState(): PreviewState {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(storageKey) || "null",
    );
    if (!stored || typeof stored !== "object")
      return structuredClone(defaultPreviewState);
    const candidate = stored as Partial<PreviewState>;
    if (
      typeof candidate.title !== "string" ||
      !candidate.title.trim() ||
      typeof candidate.goal !== "string" ||
      typeof candidate.task !== "string" ||
      !Array.isArray(candidate.criteria) ||
      !candidate.criteria.every((criterion) => typeof criterion === "string") ||
      !Array.isArray(candidate.taughtIds) ||
      !candidate.taughtIds.every((id) =>
        previewLessons.some((lesson) => lesson.id === id),
      ) ||
      !isPattern(candidate.nextPattern) ||
      typeof candidate.hasAppliedMove !== "boolean" ||
      !frameworkOptions.includes(candidate.framework || "") ||
      !candidate.reflection ||
      !isPattern(candidate.reflection.pattern) ||
      typeof candidate.reflection.note !== "string" ||
      !previewLessons.some(
        (lesson) => lesson.id === candidate.reflection?.lessonId,
      )
    )
      return structuredClone(defaultPreviewState);
    return candidate as PreviewState;
  } catch {
    return structuredClone(defaultPreviewState);
  }
}

function Panel({
  title,
  eyebrow,
  children,
  className = "",
  action,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <section className={`up-panel ${className}`}>
      <div className="up-panel-heading">
        <div>
          {eyebrow && <p className="up-kicker">{eyebrow}</p>}
          <h2>{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Mark() {
  return (
    <span className="scaffold-mark up-mark" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export default function UnitPlanningPreview() {
  const [state, setState] = useState<PreviewState>(readState);
  const [view, setView] = useState<View>("overview");
  const [selectedLessonId, setSelectedLessonId] = useState(5);
  const [note, setNote] = useState(state.reflection.note);
  const [pattern, setPattern] = useState<EvidencePattern>(
    state.reflection.pattern,
  );
  const [reflectionLessonId, setReflectionLessonId] = useState(
    state.reflection.lessonId,
  );
  const [reviewed, setReviewed] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [mentorOpen, setMentorOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [draft, setDraft] = useState(state);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [notice, setNotice] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nextMove = nextMoves[state.nextPattern];
  const selectedLesson = previewLessons.find(
    (lesson) => lesson.id === selectedLessonId,
  )!;
  const phase = unitPhases.find((item) => item.id === selectedLesson.phase)!;
  const suggestion = nextMoves[pattern];
  const nextPhaseId = previewLessons.find(
    (lesson) => lesson.id === nextMove.lessonId,
  )!.phase;
  const lessonIsAdjusted =
    state.hasAppliedMove && selectedLessonId === nextMove.lessonId;
  const isGathering = lessonIsAdjusted && state.nextPattern === "gather";
  const canReview = pattern === "gather" || note.trim().length > 0;
  const hasUnsavedEvidence =
    note !== state.reflection.note ||
    pattern !== state.reflection.pattern ||
    reflectionLessonId !== state.reflection.lessonId;

  useEffect(() => {
    const title = document.title;
    document.title = "Unit planning preview · Scaffold";
    return () => {
      document.title = title;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
  }, [state]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function navigate(next: View) {
    setView(next);
    window.scrollTo({ top: 0, behavior: "instant" });
    window.requestAnimationFrame(() =>
      headingRef.current?.focus({ preventScroll: true }),
    );
  }

  function openLesson(id: number) {
    setSelectedLessonId(id);
    navigate("lesson");
  }

  function beginReflection(lessonId: number) {
    setReflectionLessonId(lessonId);
    setNote(
      lessonId === state.reflection.lessonId ? state.reflection.note : "",
    );
    setPattern(
      lessonId === state.reflection.lessonId
        ? state.reflection.pattern
        : "gather",
    );
    setReviewed(false);
    navigate("evidence");
  }

  function reviewEvidence() {
    if (!canReview) return;
    setState((previous) => ({
      ...previous,
      reflection: { lessonId: reflectionLessonId, note: note.trim(), pattern },
    }));
    setReviewed(true);
    setNotice(
      "Evidence saved in this browser. Review the illustrative next move.",
    );
  }

  function applyMove() {
    setState((previous) => ({
      ...previous,
      nextPattern: pattern,
      hasAppliedMove: true,
    }));
    setSelectedLessonId(suggestion.lessonId);
    navigate("lesson");
    setNotice("Next teaching move updated. The unit goal stays in place.");
  }

  function resetPreview() {
    const initial = structuredClone(defaultPreviewState);
    setState(initial);
    setNote(initial.reflection.note);
    setPattern(initial.reflection.pattern);
    setReflectionLessonId(4);
    setReviewed(false);
    setSelectedLessonId(5);
    setView("overview");
    setNotice("Sample unit restored.");
  }

  function saveUnit(event: React.FormEvent) {
    event.preventDefault();
    setState((previous) => ({
      ...previous,
      title: draft.title.trim(),
      goal: draft.goal.trim(),
      task: draft.task.trim(),
      criteria: draft.criteria
        .map((criterion) => criterion.trim())
        .filter(Boolean),
    }));
    setEditOpen(false);
    setNotice("Unit details updated in this browser.");
  }

  const subtitle: Record<View, string> = {
    overview: "A shared destination. A responsive path to get there.",
    journey:
      "Follow the language work across the unit, then zoom into a lesson.",
    lesson: "Keep the unit in view. Focus support on this task.",
    evidence: "What students show you shapes what happens next.",
  };

  return (
    <div className="unit-preview">
      <a href="#unit-main" className="up-skip">
        Skip to unit workspace
      </a>
      <header className="up-header">
        <a href={import.meta.env.BASE_URL} className="up-brand">
          <span className="up-brand-tile">
            <Mark />
          </span>
          <span>
            Scaffold
            <span className="up-brand-caption">
              Thoughtful teaching. Connected.
            </span>
          </span>
        </a>
        <div className="up-header-right">
          <span className="up-preview-label">
            <span />
            Local concept preview
          </span>
          <span className="up-save-status">
            <CheckCheck size={15} aria-hidden="true" />
            {hasUnsavedEvidence
              ? "Observation not yet saved"
              : storageAvailable
                ? "Saved in this browser"
                : "Changes last for this visit"}
          </span>
          <button
            type="button"
            className="up-icon-button"
            onClick={resetPreview}
            aria-label="Reset sample unit"
            title="Reset sample unit"
          >
            <RotateCcw size={17} />
          </button>
        </div>
      </header>
      <div className="up-shell">
        <aside className="up-sidebar">
          <div>
            <p className="up-sidebar-label">Your workspace</p>
            <button
              type="button"
              className="up-sidebar-active"
              onClick={() => navigate("overview")}
            >
              <Layers3 size={18} aria-hidden="true" />
              Unit planning<span className="up-new">Preview</span>
            </button>
            <a
              className="up-sidebar-link"
              href={`${import.meta.env.BASE_URL}planner`}
            >
              <FileText size={17} aria-hidden="true" />
              Lesson planner
              <ChevronRight size={14} aria-hidden="true" />
            </a>
          </div>
          <div className="up-sidebar-unit">
            <span className="up-sidebar-label">Sample unit</span>
            <p>
              Shade, science
              <br />& making meaning
            </p>
            <span>Grade 4 · Writing + science</span>
            <div className="up-sidebar-rule" />
            <span className="up-sidebar-label">Learning sequence</span>
            <p className="up-sidebar-small">
              {state.taughtIds.length} of {previewLessons.length} lessons marked
              taught
            </p>
            <div className="up-mini-progress" aria-hidden="true">
              {previewLessons.map((lesson) => (
                <span
                  key={lesson.id}
                  className={
                    state.taughtIds.includes(lesson.id) ? "is-taught" : ""
                  }
                />
              ))}
            </div>
            <small>Readiness comes from evidence.</small>
          </div>
          <details className="up-school-context">
            <summary>
              <Languages size={16} aria-hidden="true" />
              School context
            </summary>
            <label htmlFor="up-framework">Assessment reference</label>
            <select
              id="up-framework"
              value={state.framework}
              onChange={(event) =>
                setState((previous) => ({
                  ...previous,
                  framework: event.target.value,
                }))
              }
            >
              {frameworkOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
            <p>
              Use alongside your school’s assessment. Support stays tied to the
              task and observed evidence. No descriptor mappings are applied in
              this preview.
            </p>
          </details>
          <div className="up-sidebar-note">
            <Sprout size={20} aria-hidden="true" />
            <p>
              Keep the challenge.
              <br />
              Adjust the support.
            </p>
          </div>
        </aside>
        <main id="unit-main" className="up-main">
          <div className="up-breadcrumb">
            <button type="button" onClick={() => navigate("overview")}>
              Unit planning
            </button>
            <ChevronRight size={13} aria-hidden="true" />
            <span>Sample writing unit</span>
          </div>
          <div className="up-title-row">
            <div>
              <div className="up-unit-meta">
                <span>GRADE 4</span>
                <span>WRITING + SCIENCE</span>
                <span className="up-meta-example">Teacher-defined example</span>
              </div>
              <h1 ref={headingRef} tabIndex={-1}>
                {state.title}
              </h1>
              <p className="up-subtitle">{subtitle[view]}</p>
            </div>
            <button
              type="button"
              className="up-button up-primary up-top-cta"
              onClick={() =>
                view === "evidence"
                  ? openLesson(nextMove.lessonId)
                  : view === "lesson"
                    ? beginReflection(selectedLessonId)
                    : openLesson(nextMove.lessonId)
              }
            >
              {view === "lesson"
                ? "Reflect on a lesson"
                : "Open next teaching move"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="up-concept-note">
            <Lightbulb size={15} aria-hidden="true" />
            <span>
              Fictional sample content · General planning outside approved
              curriculum profiles. All suggestions are illustrative and open to
              teacher review.
            </span>
          </div>
          <nav className="up-view-nav" aria-label="Unit views">
            {views.map(({ id, label, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-current={view === id ? "page" : undefined}
                onClick={() => navigate(id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="up-content" key={view}>
            {view === "overview" && (
              <>
                <div className="up-overview-grid">
                  <Panel
                    title="The destination"
                    eyebrow="What we’re working toward"
                    className="up-destination"
                    action={
                      <button
                        type="button"
                        className="up-text-button"
                        onClick={() => {
                          setDraft(structuredClone(state));
                          setEditOpen(true);
                        }}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        Edit unit
                      </button>
                    }
                  >
                    <p className="up-goal">{state.goal}</p>
                    <div className="up-task">
                      <span className="up-inline-label">
                        <Flag size={15} aria-hidden="true" />
                        Student-owned final task
                      </span>
                      <p>{state.task}</p>
                    </div>
                    <h3 className="up-small-heading">
                      What successful work would show
                    </h3>
                    <ul className="up-criteria">
                      {state.criteria.map((criterion, index) => (
                        <li key={`${index}-${criterion}`}>
                          <span>
                            <Check size={12} aria-hidden="true" />
                          </span>
                          {criterion}
                        </li>
                      ))}
                    </ul>
                    <p className="up-footnote">
                      Sample criteria to discuss and refine through text
                      exploration.
                    </p>
                  </Panel>
                  <Panel
                    title="One language thread"
                    eyebrow="Content + language"
                    className="up-language-card"
                  >
                    <span className="up-function">
                      Explain<span>how & why</span>
                    </span>
                    <p>Make causal relationships clear for a reader.</p>
                    <div className="up-language-level">
                      <span>Whole text</span>
                      <p>Build a connected explanation.</p>
                    </div>
                    <div className="up-language-level">
                      <span>Sentences & phrases</span>
                      <p>Connect causes, effects, and observations.</p>
                    </div>
                    <div className="up-language-level">
                      <span>Words in context</span>
                      <p>Sunlight, shade, surface, warmth.</p>
                    </div>
                    <button
                      type="button"
                      className="up-text-button"
                      onClick={() => navigate("journey")}
                    >
                      Explore the language journey
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  </Panel>
                </div>
                <div className="up-section-heading">
                  <div>
                    <p className="up-kicker">The path through the unit</p>
                    <h2>Connected learning, flexible pacing.</h2>
                  </div>
                  <button
                    type="button"
                    className="up-text-button"
                    onClick={() => navigate("journey")}
                  >
                    See all 8 lessons
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
                <div className="up-phase-strip">
                  {unitPhases.map((item, index) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() =>
                        openLesson(
                          previewLessons.find(
                            (lesson) => lesson.phase === item.id,
                          )!.id,
                        )
                      }
                      className={item.id === nextPhaseId ? "is-current" : ""}
                    >
                      <span className="up-phase-number">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.id === nextPhaseId
                          ? state.hasAppliedMove &&
                            state.nextPattern === "gather"
                            ? "Evidence check first"
                            : "Next teaching focus"
                          : previewLessons.some(
                                (lesson) =>
                                  lesson.phase === item.id &&
                                  state.taughtIds.includes(lesson.id),
                              )
                            ? "Experiences recorded"
                            : "Planned opportunity"}
                      </small>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <p className="up-sequence-caption">
                  Phases can span several lessons and be revisited. Evidence
                  guides the next move.
                </p>
                <div className="up-lower-grid">
                  <Panel
                    title="What the class is showing"
                    eyebrow="Sample classroom evidence"
                    className="up-evidence-snapshot"
                  >
                    <span className="up-quote-mark" aria-hidden="true">
                      “
                    </span>
                    <p>
                      {state.reflection.note ||
                        "No observation recorded yet. Gather evidence before deciding on support."}
                    </p>
                    <div className="up-snapshot-bottom">
                      <span>
                        From lesson {state.reflection.lessonId} · Teacher
                        observation
                      </span>
                      <button
                        type="button"
                        className="up-text-button"
                        onClick={() => navigate("evidence")}
                      >
                        Review evidence
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </Panel>
                  <Panel
                    title={nextMove.title}
                    eyebrow="Next teaching move"
                    className="up-next-card"
                  >
                    <span className="up-phase-tag">{nextMove.phase}</span>
                    <p>
                      {state.hasAppliedMove
                        ? "Adjusted after reviewing evidence. Recheck the fit as students participate."
                        : "A provisional sample focus based on the fictional observation. Review and adapt it."}
                    </p>
                    <button
                      type="button"
                      className="up-button up-secondary"
                      onClick={() => openLesson(nextMove.lessonId)}
                    >
                      Open lesson focus
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </Panel>
                </div>
              </>
            )}

            {view === "journey" && (
              <>
                <div className="up-section-heading up-flush">
                  <div>
                    <p className="up-kicker">
                      A purposeful language progression
                    </p>
                    <h2>Explain with growing control.</h2>
                    <p>
                      The language purpose stays connected. Its expression and
                      the support evolve with evidence.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="up-button up-secondary"
                    onClick={() => setMentorOpen(true)}
                  >
                    <FileText size={16} aria-hidden="true" />
                    Open sample mentor text
                  </button>
                </div>
                <div className="up-journey">
                  {unitPhases.map((item, index) => (
                    <section className="up-journey-phase" key={item.id}>
                      <div className="up-journey-track">
                        <span>{index + 1}</span>
                      </div>
                      <div className="up-journey-body">
                        <div className="up-journey-heading">
                          <div>
                            <p className="up-kicker">{item.fullName}</p>
                            <h2>{item.name}</h2>
                            <p>{item.description}</p>
                          </div>
                          <span className="up-phase-count">
                            {
                              previewLessons.filter(
                                (lesson) => lesson.phase === item.id,
                              ).length
                            }{" "}
                            {previewLessons.filter(
                              (lesson) => lesson.phase === item.id,
                            ).length === 1
                              ? "lesson"
                              : "lessons"}
                          </span>
                        </div>
                        <div className="up-journey-details">
                          <div>
                            <span className="up-inline-label">
                              <Languages size={14} aria-hidden="true" />
                              Language work
                            </span>
                            <p>{item.language}</p>
                          </div>
                          <div>
                            <span className="up-inline-label">
                              <Eye size={14} aria-hidden="true" />
                              Evidence to notice
                            </span>
                            <p>{item.watch}</p>
                          </div>
                        </div>
                        <div className="up-lesson-list">
                          {previewLessons
                            .filter((lesson) => lesson.phase === item.id)
                            .map((lesson) => (
                              <button
                                type="button"
                                className="up-lesson-row"
                                key={lesson.id}
                                onClick={() => openLesson(lesson.id)}
                              >
                                <span
                                  className={`up-lesson-num ${state.taughtIds.includes(lesson.id) ? "is-taught" : ""}`}
                                >
                                  {state.taughtIds.includes(lesson.id) ? (
                                    <Check
                                      size={14}
                                      aria-label="Marked taught"
                                    />
                                  ) : (
                                    String(lesson.id).padStart(2, "0")
                                  )}
                                </span>
                                <span>
                                  <strong>{lesson.title}</strong>
                                  <small>
                                    {lesson.minutes} min suggested ·{" "}
                                    {state.taughtIds.includes(lesson.id)
                                      ? "Marked taught"
                                      : "Planned"}
                                  </small>
                                </span>
                                <ArrowRight size={16} aria-hidden="true" />
                              </button>
                            ))}
                        </div>
                        <details className="up-phase-resources">
                          <summary>Useful shared resources</summary>
                          <p>{item.resource}</p>
                        </details>
                      </div>
                    </section>
                  ))}
                </div>
                <div className="up-method-note">
                  <Leaf size={18} aria-hidden="true" />
                  <p>
                    This writing sequence uses the Teaching and Learning Cycle.
                    Planned stages show opportunities; observations establish
                    readiness.{" "}
                    <a
                      href="https://www.wested.org/resource/scaffolding-writing-through-the-teaching-and-learning-cycle/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Read the instructional source
                      <ArrowRight size={12} aria-hidden="true" />
                    </a>
                  </p>
                </div>
              </>
            )}

            {view === "lesson" && (
              <>
                <button
                  type="button"
                  className="up-text-button up-back"
                  onClick={() => navigate("journey")}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  Back to the unit sequence
                </button>
                <div className="up-lesson-layout">
                  <div className="up-lesson-main">
                    <section className="up-lesson-intro">
                      <div className="up-unit-meta">
                        <span>LESSON {selectedLesson.id} OF 8</span>
                        <span>
                          {isGathering
                            ? "EVIDENCE GATHERING"
                            : lessonIsAdjusted
                              ? nextMove.phase
                              : phase.fullName}
                        </span>
                      </div>
                      <h2>
                        {isGathering ? nextMove.title : selectedLesson.title}
                      </h2>
                      <p>{isGathering ? nextMove.why : selectedLesson.focus}</p>
                      <div className="up-lesson-meta">
                        <span>
                          <MessageCircle size={14} aria-hidden="true" />
                          {isGathering
                            ? "Brief observation before planning"
                            : `${selectedLesson.minutes} min suggested · Flexible pacing`}
                        </span>
                        <button
                          type="button"
                          aria-pressed={state.taughtIds.includes(
                            selectedLesson.id,
                          )}
                          className="up-text-button"
                          onClick={() =>
                            setState((previous) => ({
                              ...previous,
                              taughtIds: previous.taughtIds.includes(
                                selectedLesson.id,
                              )
                                ? previous.taughtIds.filter(
                                    (id) => id !== selectedLesson.id,
                                  )
                                : [...previous.taughtIds, selectedLesson.id],
                            }))
                          }
                        >
                          <Check size={14} aria-hidden="true" />
                          {state.taughtIds.includes(selectedLesson.id)
                            ? "Marked taught · Undo"
                            : "Mark lesson as taught"}
                        </button>
                      </div>
                    </section>
                    {lessonIsAdjusted && (
                      <div className="up-adjustment-note">
                        <Leaf size={17} aria-hidden="true" />
                        <p>
                          <strong>
                            Adjusted from your selected evidence pattern.
                          </strong>{" "}
                          {nextMove.why}
                        </p>
                      </div>
                    )}
                    <Panel
                      title="The work students do"
                      eyebrow="Curriculum connection · general planning"
                    >
                      <div className="up-plan-block">
                        <h3>Unit destination</h3>
                        <p>{state.goal}</p>
                      </div>
                      <div className="up-plan-block">
                        <h3>Today’s language focus</h3>
                        <p>
                          {isGathering
                            ? "Notice how students currently communicate the relationship before selecting support."
                            : selectedLesson.language}
                        </p>
                      </div>
                      <div className="up-plan-block">
                        <h3>Student task</h3>
                        <p>
                          {isGathering ? nextMove.student : selectedLesson.task}
                        </p>
                      </div>
                    </Panel>
                    <Panel
                      title={isGathering ? "Gather evidence first" : "Try this"}
                      eyebrow="Illustrative teacher move"
                      className="up-teaching-panel"
                    >
                      <div className="up-action-line">
                        <span>01</span>
                        <div>
                          <h3>Teacher does</h3>
                          <p>
                            {lessonIsAdjusted
                              ? nextMove.teacher
                              : selectedLesson.teacher}
                          </p>
                        </div>
                      </div>
                      <div className="up-action-line">
                        <span>02</span>
                        <div>
                          <h3>Students do</h3>
                          <p>
                            {lessonIsAdjusted
                              ? nextMove.student
                              : selectedLesson.student}
                          </p>
                        </div>
                      </div>
                      <div className="up-owned">
                        <Sprout size={19} aria-hidden="true" />
                        <div>
                          <h3>Students still own</h3>
                          <p>
                            {lessonIsAdjusted
                              ? nextMove.ownership
                              : selectedLesson.ownership}
                          </p>
                        </div>
                      </div>
                    </Panel>
                    <Panel
                      title="What to watch for"
                      eyebrow="Evidence determines the adjustment"
                    >
                      <p className="up-watch-lead">
                        {lessonIsAdjusted
                          ? nextMove.watch
                          : selectedLesson.evidence}
                      </p>
                      <div className="up-adjust-grid">
                        <div>
                          <span className="up-inline-label">
                            <ArrowDown size={14} aria-hidden="true" />
                            Fade when
                          </span>
                          <p>
                            {lessonIsAdjusted
                              ? nextMove.fade
                              : selectedLesson.fade}
                          </p>
                        </div>
                        <div>
                          <span className="up-inline-label">
                            <RotateCcw size={14} aria-hidden="true" />
                            Change or increase when
                          </span>
                          <p>
                            {lessonIsAdjusted
                              ? nextMove.adjust
                              : selectedLesson.adjust}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="up-button up-primary"
                        onClick={() => beginReflection(selectedLesson.id)}
                      >
                        Record what you noticed
                        <ArrowRight size={15} aria-hidden="true" />
                      </button>
                    </Panel>
                  </div>
                  <aside className="up-lesson-aside">
                    <section className="up-context-card">
                      <p className="up-kicker">The unit stays in view</p>
                      <span className="up-context-icon">
                        <Languages size={23} aria-hidden="true" />
                      </span>
                      <h2>Explain how & why.</h2>
                      <p>
                        Today’s work builds toward an explanation students
                        author themselves.
                      </p>
                      <h3>Shared success criteria</h3>
                      <ul>
                        {state.criteria.map((criterion, index) => (
                          <li key={index}>{criterion}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className="up-text-button"
                        onClick={() => setMentorOpen(true)}
                      >
                        View sample mentor text
                        <ArrowRight size={14} aria-hidden="true" />
                      </button>
                    </section>
                    <details className="up-lesson-selection" open>
                      <summary>Move between lessons</summary>
                      {previewLessons.map((lesson) => (
                        <button
                          type="button"
                          key={lesson.id}
                          aria-current={
                            lesson.id === selectedLessonId ? "step" : undefined
                          }
                          onClick={() => openLesson(lesson.id)}
                        >
                          <span>{String(lesson.id).padStart(2, "0")}</span>
                          {lesson.title}
                        </button>
                      ))}
                    </details>
                  </aside>
                </div>
              </>
            )}

            {view === "evidence" && (
              <>
                <div className="up-section-heading up-flush">
                  <div>
                    <p className="up-kicker">Observe → interpret → decide</p>
                    <h2>Let the evidence lead.</h2>
                    <p>
                      Keep the learning goal steady. Adjust the next teaching
                      move.
                    </p>
                  </div>
                </div>
                <div className="up-reflection-layout">
                  <Panel
                    title="What did you notice?"
                    eyebrow="Teacher observation"
                  >
                    <label className="up-field" htmlFor="up-evidence-lesson">
                      Reflecting on
                      <select
                        id="up-evidence-lesson"
                        value={reflectionLessonId}
                        onChange={(event) =>
                          beginReflection(Number(event.target.value))
                        }
                      >
                        {previewLessons.map((lesson) => (
                          <option value={lesson.id} key={lesson.id}>
                            {lesson.id}. {lesson.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="up-field" htmlFor="up-evidence-note">
                      Observable classroom evidence
                      <textarea
                        id="up-evidence-note"
                        value={note}
                        onChange={(event) => {
                          setNote(event.target.value);
                          setReviewed(false);
                        }}
                        rows={6}
                        maxLength={2400}
                        placeholder="What could students do? What changed with a prompt or resource?"
                      />
                    </label>
                    <p className="up-input-hint">
                      Use anonymous observations. Include what students did with
                      and without support.
                    </p>
                    <fieldset className="up-pattern-field">
                      <legend>Which pattern best fits your observation?</legend>
                      {evidencePatterns.map((item) => (
                        <label
                          key={item.id}
                          className={pattern === item.id ? "is-selected" : ""}
                        >
                          <input
                            type="radio"
                            name="evidence-pattern"
                            value={item.id}
                            checked={pattern === item.id}
                            onChange={() => {
                              setPattern(item.id);
                              setReviewed(false);
                            }}
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </fieldset>
                    <p className="up-footnote">
                      Your selected pattern drives the illustrative suggestion.
                      Notes are saved locally when you review; no AI analysis is
                      performed.
                    </p>
                    <button
                      type="button"
                      className="up-button up-primary"
                      disabled={!canReview}
                      onClick={reviewEvidence}
                    >
                      Review next move
                      <ArrowRight size={16} aria-hidden="true" />
                    </button>
                    {!canReview && (
                      <p className="up-input-hint">
                        Add an observation, or choose to gather more evidence.
                      </p>
                    )}
                  </Panel>
                  <div className="up-decision-column">
                    {reviewed ? (
                      <Panel
                        title={suggestion.title}
                        eyebrow="Illustrative suggestion · teacher review"
                        className="up-decision-card"
                      >
                        <span className="up-phase-tag">{suggestion.phase}</span>
                        <div className="up-plan-block">
                          <h3>Why this move</h3>
                          <p>{suggestion.why}</p>
                        </div>
                        <div className="up-plan-block">
                          <h3>Try this</h3>
                          <p>{suggestion.teacher}</p>
                        </div>
                        <div className="up-plan-block">
                          <h3>Students still own</h3>
                          <p>{suggestion.ownership}</p>
                        </div>
                        <div className="up-plan-block">
                          <h3>Evidence for less support</h3>
                          <p>{suggestion.fade}</p>
                        </div>
                        <div className="up-plan-block">
                          <h3>Change or increase support when</h3>
                          <p>{suggestion.adjust}</p>
                        </div>
                        <button
                          type="button"
                          className="up-button up-primary"
                          onClick={applyMove}
                        >
                          {pattern === "gather"
                            ? "Use this observation move"
                            : "Use for the next lesson"}
                          <ArrowRight size={16} aria-hidden="true" />
                        </button>
                        <p className="up-footnote">
                          This updates the next focus after your review. Lessons
                          are not automatically marked taught.
                        </p>
                      </Panel>
                    ) : (
                      <section className="up-reflection-empty">
                        <span className="up-empty-icon">
                          <Compass
                            size={32}
                            strokeWidth={1.3}
                            aria-hidden="true"
                          />
                        </span>
                        <p className="up-kicker">A thoughtful next step</p>
                        <h2>
                          Small observations.
                          <br />
                          Useful adjustments.
                        </h2>
                        <p>
                          Review your evidence and select a pattern to explore a
                          possible next move.
                        </p>
                        <div className="up-response-options">
                          <span>Rehearse</span>
                          <span>Fade</span>
                          <span>Revisit</span>
                          <span>Observe</span>
                        </div>
                      </section>
                    )}
                    <div className="up-constant-goal">
                      <Flag size={17} aria-hidden="true" />
                      <div>
                        <span className="up-kicker">
                          The destination stays steady
                        </span>
                        <p>{state.goal}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
          <footer className="up-footer">
            <span>Scaffold / Unit planning concept</span>
            <div>
              <button
                type="button"
                className="up-mobile-context-button"
                onClick={() => setContextOpen(true)}
              >
                <Languages size={14} aria-hidden="true" />
                School context
              </button>
              <button type="button" onClick={() => window.print()}>
                <Printer size={14} aria-hidden="true" />
                Print this view
              </button>
              <details>
                <summary>About this preview</summary>
                <p>
                  Fictional sample unit and observations. General planning
                  outside approved curriculum profiles. Prepared examples
                  illustrate evidence-informed decisions; no live generation or
                  assessment mapping. Changes stay in this browser. The existing
                  planner and curriculum files are unchanged.
                </p>
              </details>
            </div>
          </footer>
        </main>
      </div>
      <div className="up-toast" role="status" aria-live="polite">
        {notice && (
          <span>
            <Check size={16} aria-hidden="true" />
            {notice}
          </span>
        )}
      </div>
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="up-dialog">
          <DialogHeader>
            <DialogTitle>Edit the sample unit</DialogTitle>
            <DialogDescription>
              Keep the destination clear. These changes are saved in this
              browser.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={saveUnit}>
            <label className="up-field">
              Unit title
              <input
                required
                maxLength={140}
                value={draft.title}
                onChange={(event) =>
                  setDraft((previous) => ({
                    ...previous,
                    title: event.target.value,
                  }))
                }
              />
            </label>
            <label className="up-field">
              Integrated content and language goal
              <textarea
                required
                rows={3}
                maxLength={1000}
                value={draft.goal}
                onChange={(event) =>
                  setDraft((previous) => ({
                    ...previous,
                    goal: event.target.value,
                  }))
                }
              />
            </label>
            <label className="up-field">
              Student-owned final task
              <textarea
                required
                rows={3}
                maxLength={1200}
                value={draft.task}
                onChange={(event) =>
                  setDraft((previous) => ({
                    ...previous,
                    task: event.target.value,
                  }))
                }
              />
            </label>
            <label className="up-field">
              Success criteria · one per line
              <textarea
                required
                rows={4}
                maxLength={1600}
                value={draft.criteria.join("\n")}
                onChange={(event) =>
                  setDraft((previous) => ({
                    ...previous,
                    criteria: event.target.value.split("\n"),
                  }))
                }
              />
            </label>
            <div className="up-dialog-actions">
              <button
                type="button"
                className="up-button up-secondary"
                onClick={() => setEditOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="up-button up-primary"
                disabled={
                  !draft.title.trim() ||
                  !draft.goal.trim() ||
                  !draft.task.trim() ||
                  !draft.criteria.some((criterion) => criterion.trim())
                }
              >
                Save unit details
                <Check size={15} aria-hidden="true" />
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={contextOpen} onOpenChange={setContextOpen}>
        <DialogContent className="up-dialog">
          <DialogHeader>
            <DialogTitle>School context</DialogTitle>
            <DialogDescription>
              Use Scaffold alongside your school’s assessment approach.
            </DialogDescription>
          </DialogHeader>
          <label className="up-field" htmlFor="up-framework-dialog">
            Assessment reference
            <select
              id="up-framework-dialog"
              value={state.framework}
              onChange={(event) =>
                setState((previous) => ({
                  ...previous,
                  framework: event.target.value,
                }))
              }
            >
              {frameworkOptions.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <p className="up-footnote">
            Support stays tied to the task and observed evidence. This preview
            does not apply descriptor mappings or assign proficiency bands.
          </p>
          <button
            type="button"
            className="up-button up-primary"
            onClick={() => setContextOpen(false)}
          >
            Done
            <Check size={15} aria-hidden="true" />
          </button>
        </DialogContent>
      </Dialog>
      <Dialog open={mentorOpen} onOpenChange={setMentorOpen}>
        <DialogContent className="up-dialog up-mentor-dialog">
          <DialogHeader>
            <p className="up-kicker">Illustrative mentor text</p>
            <DialogTitle>Why can a shaded bench stay cooler?</DialogTitle>
            <DialogDescription>
              A prepared example for teacher review. Check accuracy, audience,
              and cultural relevance before classroom use.
            </DialogDescription>
          </DialogHeader>
          <article className="up-mentor-text">
            <p>
              A bench in direct sunlight can become warmer than a similar bench
              in the shade.
            </p>
            <p>
              Sunlight transfers energy to the bench’s surface. The surface
              warms as it absorbs that energy. When a tree or a shelter shades
              the bench, it blocks some direct sunlight from reaching the
              surface. As a result, the shaded bench can stay cooler.
            </p>
            <p>
              We can compare observations of similar benches to investigate this
              relationship. Other conditions also matter, so one observation
              does not tell us everything.
            </p>
          </article>
          <div className="up-mentor-prompts">
            <h3>Explore the choices together</h3>
            <ul>
              <li>What is this text helping its reader understand?</li>
              <li>How does “as a result” connect the ideas here?</li>
              <li>Which observation would support the explanation?</li>
              <li>How could we express the same relationship another way?</li>
            </ul>
          </div>
          <p className="up-footnote">
            Use this as a parallel example. Students choose their own location,
            evidence, and language for their final explanation.
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
