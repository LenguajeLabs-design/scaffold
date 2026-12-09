import { timingForPlan } from "@/lib/plan-settings";
import { LessonXray } from "./LessonXray";
import { readLessonXray } from "@/lib/lesson-xray";
import type { ReactNode } from "react";
import { ClipboardList, Languages, Pencil, Route } from "lucide-react";
import type { SharedPlanSnapshot } from "@/lib/shared-plan";
import type { PlanningDiagnosis } from "@/lib/planning-diagnosis";
import {
  expectationMismatch,
  lessonQuickGuide,
  lessonSupportLabels,
} from "@/lib/lesson-presentation";
import {
  printJudgment,
  fadingListIncludesReadiness,
  fadingTextIncludesAdjustment,
  splitPrintReasoning,
  printMaterials,
  printStages,
  uniquePrintText,
  withoutPrintReasons,
  type PrintTimings,
} from "@/lib/lesson-print-presentation";
import { printedStageText } from "@/lib/lesson-timing";
import { SCAFFOLD_ALTERNATIVES } from "@/lib/planning-diagnosis";
import { LessonPlanText } from "./LessonPlanText";
import "./lesson-print.css";
import { BridgeContent, HomeLanguageDeskCards } from "./HomeLanguageBridge";
import { readHomeLanguageBridge } from "@/lib/home-language-bridge";

function Section({
  title,
  children,
  tone = "",
  icon,
}: {
  title: string;
  children: ReactNode;
  tone?: string;
  icon?: ReactNode;
}) {
  return (
    <section className={`lesson-print-section ${tone}`}>
      <h2>
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function PrintableLesson({
  displayed,
  diagnosis,
  includeReasoning = false,
  timings = {},
}: {
  displayed: SharedPlanSnapshot;
  diagnosis: PlanningDiagnosis;
  includeReasoning?: boolean;
  timings?: PrintTimings;
}) {
  const { lesson } = displayed;
  const bridge = readHomeLanguageBridge(lesson.homeLanguageBridge);
  const hasXray = Boolean(readLessonXray(lesson.lessonXray));
  const guide = lessonQuickGuide(lesson, diagnosis);
  const mismatch = expectationMismatch(lesson);
  const stages = printStages.filter(({ key }) => lesson[key]?.trim());
  const hasTiming = stages.some(({ key }) => timings[key] !== undefined);
  const total = hasTiming
    ? Number(
        stages
          .reduce((sum, { key }) => sum + Number(timings[key] || 0), 0)
          .toFixed(10),
      )
    : null;
  const lessonLength =
    timingForPlan(displayed)?.lessonLength ?? total;
  const materials = printMaterials(lesson.teacherNotes || "");
  const seen = new Set<string>();
  const normalized = (value: string) =>
    value
      .trim()
      .replace(/^(?:Teacher move|Student ownership):\s*/i, "")
      .replace(/\s+/g, " ");
  function texts(values: (string | undefined)[]) {
    return uniquePrintText(values).filter((text) => {
      const key = normalized(text);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function body(values: (string | undefined)[], headingLevel: 3 | 4 = 3) {
    return texts(values).map((text, i) => (
      <LessonPlanText key={i} text={text} headingLevel={headingLevel} />
    ));
  }
  const mainMove = withoutPrintReasons(guide.move);
  const supportParts = uniquePrintText(
    [
      withoutPrintReasons(lesson.scaffoldPlan),
      withoutPrintReasons(diagnosis.chosenScaffold),
    ].flatMap((text) =>
      text
        .split(/(?=^(?:Teacher move|Student move|Student ownership):)/m)
        .map((part) => part.trim()),
    ),
  );
  const ownership = uniquePrintText([
    diagnosis.studentOwnedWork,
    ...supportParts
      .filter((text) => /^Student ownership:/i.test(text))
      .map((text) => text.replace(/^Student ownership:\s*/i, "")),
  ]);
  const fullSupport = supportParts.filter(
    (text) => !/^Student ownership:/i.test(text),
  );
  const whyLines = uniquePrintText([
    lesson.scaffoldPlan,
    diagnosis.chosenScaffold,
  ]).flatMap((text) => splitPrintReasoning(text).reasons);
  const remainingFrames = uniquePrintText(lesson.sentenceFrames).filter(
    (frame) => !guide.frame || normalized(frame) !== normalized(guide.frame),
  );
  const noteKey = (text: string) =>
    normalized(
      text.replace(
        /^[^:\n]{0,50}\b(?:example|evidence|observations?)\s*:\s*/i,
        "",
      ),
    );
  const notes = uniquePrintText([
    materials.notes,
    diagnosis.classroomEvidence,
  ]).filter(
    (text, i, values) =>
      i === 0 ||
      !values
        .slice(0, i)
        .some((previous) =>
          previous
            .split(/\n\s*\n/)
            .some((block) => noteKey(block) === noteKey(text)),
        ),
  );
  const hasReviewContent =
    [
      diagnosis.evidenceToGather,
      lesson.formativeAssessment,
      lesson.scaffoldFadingPlan,
      diagnosis.fadeWhen,
      diagnosis.changeOrIncreaseWhen,
      ...ownership,
      ...notes,
    ].some((value) => value?.trim()) ||
    (includeReasoning &&
      (diagnosis.likelyBarrier?.trim() || whyLines.length > 0)) ||
    diagnosis.selectedAlternativeIds.length > 0;
  const alternatives = SCAFFOLD_ALTERNATIVES.filter((option) =>
    diagnosis.selectedAlternativeIds.includes(option.id),
  );
  const listenFor =
    diagnosis.evidenceToGather?.trim() || lesson.formativeAssessment?.trim();
  const fadingListHasReadiness = fadingListIncludesReadiness(
    lesson.scaffoldFadingPlan || "",
  );
  return (
    <main
      className="lesson-print hidden print:block"
      aria-label="Teacher plan"
      lang="en"
      data-include-reasoning={includeReasoning}
    >
      <section
        className="lesson-print-page lesson-print-overview"
        aria-label="Lesson quick guide"
      >
        <header className="lesson-print-brand">
          <strong>Scaffold</strong>
          <span>Teacher plan · At a glance</span>
        </header>
        <h1>{lesson.title}</h1>
        <p className="lesson-print-meta">
          <span>{displayed.gradeLevel}</span>
          <span>
            {lessonSupportLabels[displayed.languageSupportLevel] ||
              "Language support"}
          </span>
          {lessonLength !== null && <span>{lessonLength} minutes</span>}
          {displayed.unitProfile && <span>{displayed.unitProfile}</span>}
        </p>
        {displayed.topic &&
          normalized(displayed.topic) !== normalized(lesson.title) && (
            <p className="lesson-print-small">
              <strong>Lesson focus:</strong> {displayed.topic}
            </p>
          )}
        <p className="lesson-print-judgment">
          {printJudgment(diagnosis.judgmentStatus)}
        </p>
        {mismatch && (
          <aside className="lesson-print-review">
            <strong>Check expected work.</strong> {mismatch.message}
          </aside>
        )}
        {mainMove && (
          <Section
            title="Try this first"
            tone="lesson-print-first"
            icon={<Route aria-hidden="true" />}
          >
            {body([mainMove])}
            {guide.frame && (
              <blockquote className="lesson-print-main-frame">
                <span>Sentence frame</span>
                {guide.frame}
              </blockquote>
            )}
          </Section>
        )}
        <div className="lesson-print-grid">
          {guide.goal && (
            <Section
              title="Lesson goal"
              tone="lesson-print-goal"
              icon={<Pencil aria-hidden="true" />}
            >
              {body([
                guide.goal,
                lesson.integratedUnitGoal,
                diagnosis.learningGoal,
              ])}
            </Section>
          )}
          {[
            lesson.languageObjective,
            lesson.languageFunctionObjective,
            lesson.languageFeatureObjective,
            diagnosis.languageDemand,
          ].some((v) => v?.trim()) && (
            <Section
              title="Language objective"
              tone="lesson-print-language"
              icon={<Languages aria-hidden="true" />}
            >
              {body([
                lesson.languageObjective,
                lesson.languageFunctionObjective,
                lesson.languageFeatureObjective,
                diagnosis.languageDemand,
              ])}
            </Section>
          )}
        </div>
        <div className="lesson-print-grid lesson-print-resources">
          {!!lesson.keyVocabulary.filter((v) => v.trim()).length && (
            <Section
              title="Key vocabulary"
              tone="lesson-print-materials"
              icon={<ClipboardList aria-hidden="true" />}
            >
              <p>{lesson.keyVocabulary.filter((v) => v.trim()).join(" · ")}</p>
            </Section>
          )}
          {!!remainingFrames.length && (
            <Section
              title={guide.frame ? "More sentence frames" : "Sentence frames"}
              tone="lesson-print-materials"
              icon={<ClipboardList aria-hidden="true" />}
            >
              <ol>
                {remainingFrames.map((frame, i) => (
                  <li key={i}>{frame}</li>
                ))}
              </ol>
            </Section>
          )}
        </div>
        {(materials.materials ||
          lesson.sentenceFrames.length ||
          lesson.keyVocabulary.length) && (
          <Section title="Materials">
            {materials.materials && body([materials.materials])}
            {(lesson.sentenceFrames.length > 0 ||
              lesson.keyVocabulary.length > 0) && (
              <p className="lesson-print-small">
                Student page with{" "}
                {lesson.sentenceFrames.length > 0 ? "sentence frames" : ""}
                {lesson.sentenceFrames.length > 0 &&
                lesson.keyVocabulary.length > 0
                  ? " and "
                  : ""}
                {lesson.keyVocabulary.length > 0 ? "a word bank" : ""}. Print
                the student page separately.
              </p>
            )}
          </Section>
        )}
        {bridge && <section className="home-bridge lesson-print-bridge"><BridgeContent bridge={bridge} /></section>}
        {!stages.length &&
          !hasReviewContent &&
          !hasXray &&
          fullSupport.some((v) => !seen.has(normalized(v))) && (
            <Section title="Teaching support">{body(fullSupport)}</Section>
          )}
      </section>
      {stages.length > 0 && (
        <section
          className="lesson-print-page lesson-print-flow"
          aria-labelledby="print-flow-heading"
        >
          <h2 id="print-flow-heading" className="lesson-print-major">
            <Route aria-hidden="true" />
            Lesson flow
            {lessonLength !== null && (
              <small>
                {total !== null && total !== lessonLength
                  ? `Steps add up to ${total} of ${lessonLength} min`
                  : `${lessonLength} minutes`}
              </small>
            )}
          </h2>
          {hasXray && fullSupport.some((v) => !seen.has(normalized(v))) && (
            <div className="lesson-print-section">
              <h3>Teaching support</h3>
              {body(fullSupport, 4)}
            </div>
          )}
          <ol className="lesson-print-sequence">
            {stages.map(({ key, label }, i) => (
              <li
                key={key}
                className={`lesson-print-stage${lesson[key].length > 1200 ? " lesson-print-stage--long" : ""}`}
              >
                <div className="lesson-print-stage-heading">
                  <span className="lesson-print-number">{i + 1}</span>
                  <h3>{label}</h3>
                  {timings[key] && (
                    <span className="lesson-print-minutes">
                      {timings[key]} min
                    </span>
                  )}
                </div>
                <LessonPlanText
                  text={printedStageText(lesson[key])}
                  headingLevel={4}
                />
              </li>
            ))}
          </ol>
        </section>
      )}
      {(hasReviewContent ||
        hasXray ||
        fullSupport.some((v) => !seen.has(normalized(v)))) && (
        <section
          className="lesson-print-page lesson-print-reference"
          aria-label="Listen, adjust and notes"
        >
          <h2 className="lesson-print-major">Listen, adjust and notes</h2>
          <LessonXray value={lesson.lessonXray} print />
          {listenFor && (
            <Section title="Listen for">
              <p>{listenFor.replace(/\s+/g, " ")}</p>
            </Section>
          )}
          {(!stages.length || !hasXray) &&
            fullSupport.some((v) => !seen.has(normalized(v))) && (
              <Section title="Teaching support">{body(fullSupport)}</Section>
            )}
          {[
            lesson.scaffoldFadingPlan,
            diagnosis.fadeWhen,
            diagnosis.changeOrIncreaseWhen,
          ].some((v) => v?.trim()) && (
            <Section
              title="When to fade or change support"
              tone="lesson-print-fade"
            >
              {body([lesson.scaffoldFadingPlan])}
              {diagnosis.fadeWhen &&
                !fadingListHasReadiness &&
                !seen.has(normalized(diagnosis.fadeWhen)) && (
                  <div className="lesson-print-cue">
                    <h3>Ready for less support</h3>
                    {body([diagnosis.fadeWhen], 4)}
                  </div>
                )}
              {diagnosis.changeOrIncreaseWhen &&
                !fadingTextIncludesAdjustment(
                  lesson.scaffoldFadingPlan || "",
                ) &&
                !seen.has(normalized(diagnosis.changeOrIncreaseWhen)) && (
                  <div className="lesson-print-cue">
                    <h3>If students need a different cue</h3>
                    {body([diagnosis.changeOrIncreaseWhen], 4)}
                  </div>
                )}
            </Section>
          )}
          {ownership.length > 0 && (
            <Section title="What students still choose">
              {body(ownership)}
            </Section>
          )}
          {(materials.notes || diagnosis.classroomEvidence)?.trim() && (
            <Section title="Classroom notes">{body(notes)}</Section>
          )}
          {alternatives.length > 0 && (
            <Section title="Kept support alternatives">
              <ul>
                {alternatives.map((option) => (
                  <li key={option.id}>{option.title}</li>
                ))}
              </ul>
            </Section>
          )}
          {includeReasoning &&
            (diagnosis.likelyBarrier?.trim() || whyLines.length > 0) && (
              <Section
                title="Why this support fits"
                tone="lesson-print-reasoning"
              >
                {body([...whyLines, diagnosis.likelyBarrier])}
              </Section>
            )}
        </section>
      )}
      {bridge && <HomeLanguageDeskCards bridge={bridge} />}
    </main>
  );
}
