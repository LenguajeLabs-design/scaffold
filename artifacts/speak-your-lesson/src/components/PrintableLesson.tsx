import type { ReactNode } from "react";
import type { SharedPlanSnapshot } from "@/lib/shared-plan";
import type { PlanningDiagnosis } from "@/lib/planning-diagnosis";
import {
  expectationMismatch,
  judgmentLabel,
  lessonQuickGuide,
  lessonSupportLabels,
} from "@/lib/lesson-presentation";
import { SCAFFOLD_ALTERNATIVES } from "@/lib/planning-diagnosis";
import { LessonPlanText } from "./LessonPlanText";
import "./lesson-print.css";

function Section({
  title,
  children,
  tone = "",
}: {
  title: string;
  children: ReactNode;
  tone?: string;
}) {
  return (
    <section className={`lesson-print-section ${tone}`}>
      <table role="presentation">
        <thead>
          <tr>
            <td>
              <h2>{title}</h2>
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{children}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

export function PrintableLesson({
  displayed,
  diagnosis,
}: {
  displayed: SharedPlanSnapshot;
  diagnosis: PlanningDiagnosis;
}) {
  const { lesson } = displayed;
  const guide = lessonQuickGuide(lesson, diagnosis);
  const mismatch = expectationMismatch(lesson);
  const frames = guide.frame
    ? [guide.frame]
    : lesson.sentenceFrames.slice(0, 3);
  const seen = new Set<string>();
  const normalized = (value: string) => value.trim().replace(/\s+/g, " ");
  const remember = (value: string) => {
    if (value.trim()) seen.add(normalized(value));
    return value;
  };
  function reference(title: string, value?: string) {
    if (!value?.trim() || seen.has(normalized(value))) return null;
    remember(value);
    return (
      <div
        className={`lesson-print-reference-field${value.length < 900 ? " lesson-print-reference-field--short" : ""}`}
        key={title}
      >
        <h3>{title}</h3>
        <LessonPlanText text={value} headingLevel={4} />
      </div>
    );
  }
  const date = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return (
    <div className="lesson-print hidden print:block" lang="en">
      <section
        className="lesson-print-overview"
        aria-label="Lesson quick guide"
      >
        <header className="lesson-print-brand">
          <strong>Scaffold</strong>
          <span>Printed {date}</span>
        </header>
        <h1>{lesson.title}</h1>
        <p className="lesson-print-meta">
          {displayed.gradeLevel} ·{" "}
          {lessonSupportLabels[displayed.languageSupportLevel] ||
            "Language support"}{" "}
          for this task · Level {displayed.languageSupportLevel}
        </p>
        <p className="lesson-print-judgment">
          <strong>Evidence judgment:</strong> {judgmentLabel(diagnosis)}
        </p>
        {mismatch && (
          <aside className="lesson-print-review">
            <strong>Check expected work.</strong> {mismatch.message}
          </aside>
        )}
        <Section title="Lesson goal" tone="lesson-print-blue">
          <p>{remember(guide.goal)}</p>
        </Section>
        <Section title="Try this first" tone="lesson-print-mint">
          <LessonPlanText text={remember(guide.move)} headingLevel={4} />
        </Section>
        {!!frames.length && (
          <Section
            title={
              guide.frame ? "Sentence frame" : "Sentence frames to choose from"
            }
            tone="lesson-print-frames"
          >
            <ol>
              {frames.map((frame, i) => (
                <li key={i}>{frame}</li>
              ))}
            </ol>
            {!guide.frame && lesson.sentenceFrames.length > 3 && (
              <p className="lesson-print-small">
                First 3 of {lesson.sentenceFrames.length} frames. The complete
                list follows in the reference section.
              </p>
            )}
          </Section>
        )}
        {(guide.watch || guide.fade || guide.change) && (
          <Section title="Evidence to watch" tone="lesson-print-lavender">
            {guide.watch && (
              <div>
                <h3>Listen for</h3>
                <LessonPlanText text={remember(guide.watch)} headingLevel={4} />
              </div>
            )}
            {guide.fade && (
              <div>
                <h3>Fade when</h3>
                <LessonPlanText text={remember(guide.fade)} headingLevel={4} />
              </div>
            )}
            {guide.change && (
              <div>
                <h3>Change support when</h3>
                <LessonPlanText
                  text={remember(guide.change)}
                  headingLevel={4}
                />
              </div>
            )}
          </Section>
        )}
        <p className="lesson-print-small">
          Generated suggestions for teacher review. Full lesson flow and
          supporting detail follow.
        </p>
      </section>

      <section
        className="lesson-print-flow"
        aria-labelledby="print-flow-heading"
      >
        <h2 id="print-flow-heading" className="lesson-print-major">
          Lesson flow
        </h2>
        {(
          [
            ["Warm-Up", lesson.warmUp],
            ["Main Activity", lesson.mainActivity],
            ["Speaking Activity", lesson.speakingActivity],
            ["Exit Ticket", lesson.exitTicket],
          ] as const
        ).map(([title, content], i) => (
          <section
            key={title}
            className="lesson-print-stage"
            aria-label={title}
          >
            <table role="presentation">
              <thead>
                <tr>
                  <td>
                    <h3>
                      <span>{i + 1}</span> {title}
                    </h3>
                  </td>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <LessonPlanText text={content} headingLevel={4} />
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
        ))}
      </section>

      <section
        className="lesson-print-reference"
        aria-label="Full plan reference"
      >
        <h2 className="lesson-print-major">Full plan reference</h2>
        <Section title="Goals and language" tone="lesson-print-blue">
          {reference("Integrated unit goal", lesson.integratedUnitGoal)}
          {reference("Content objective", lesson.contentObjective)}
          {reference("Language objective", lesson.languageObjective)}
          {reference("Language function", lesson.languageFunctionObjective)}
          {reference("Language feature", lesson.languageFeatureObjective)}
        </Section>
        {lesson.sentenceFrames.length > frames.length && (
          <Section title="All sentence frames" tone="lesson-print-frames">
            <ol>
              {lesson.sentenceFrames.map((frame, i) => (
                <li key={i}>{frame}</li>
              ))}
            </ol>
          </Section>
        )}
        {!!lesson.keyVocabulary.length && (
          <Section title="Key vocabulary" tone="lesson-print-sun">
            <p>{lesson.keyVocabulary.join(" · ")}</p>
          </Section>
        )}
        <Section title="Why this support fits">
          {reference("Learning goal", diagnosis.learningGoal)}
          {reference("Language demand", diagnosis.languageDemand)}
          {reference("Likely barrier", diagnosis.likelyBarrier)}
          {reference("Classroom evidence", diagnosis.classroomEvidence)}
          {reference("Evidence to gather", diagnosis.evidenceToGather)}
          {reference("What students own", diagnosis.studentOwnedWork)}
          {reference("Chosen scaffold", diagnosis.chosenScaffold)}
          {reference("Fade support when", diagnosis.fadeWhen)}
          {reference(
            "Change or increase support when",
            diagnosis.changeOrIncreaseWhen,
          )}
          {!!diagnosis.selectedAlternativeIds.length && (
            <div className="lesson-print-reference-field">
              <h3>Kept support alternatives</h3>
              <ul>
                {SCAFFOLD_ALTERNATIVES.filter((option) =>
                  diagnosis.selectedAlternativeIds.includes(option.id),
                ).map((option) => (
                  <li key={option.id}>{option.title}</li>
                ))}
              </ul>
            </div>
          )}
        </Section>
        {[
          lesson.scaffoldPlan,
          lesson.scaffoldFadingPlan,
          lesson.formativeAssessment,
          lesson.teacherNotes,
        ].some((value) => value?.trim() && !seen.has(normalized(value))) && (
          <Section title="Full teaching support and notes">
            {reference("Scaffold plan", lesson.scaffoldPlan)}
            {reference("Scaffold fading", lesson.scaffoldFadingPlan)}
            {reference("Formative assessment", lesson.formativeAssessment)}
            {reference("Teacher notes", lesson.teacherNotes)}
          </Section>
        )}
        {displayed.topic && (
          <p className="lesson-print-small">
            <strong>Planning focus:</strong> {displayed.topic}
          </p>
        )}
        {displayed.unitProfile && (
          <p className="lesson-print-small">
            <strong>Unit context:</strong> {displayed.unitProfile}
          </p>
        )}
        {!!lesson.sourcesUsed?.length && (
          <p className="lesson-print-small">
            Planning basis: Scaffold instructional guidance at Support Level{" "}
            {displayed.languageSupportLevel}
            {displayed.unitProfile ? ` and ${displayed.unitProfile}` : ""}.
          </p>
        )}
        <p className="lesson-print-small">
          General instructional suggestions. No approved unit curriculum profile
          is linked to this plan.
        </p>
      </section>
    </div>
  );
}
