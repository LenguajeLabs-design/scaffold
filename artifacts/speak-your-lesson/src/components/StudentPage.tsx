import type { LessonPlan } from "@workspace/api-client-react";
import { isOralStudentTask, studentPrintPrompts } from "@/lib/lesson-print-presentation";
import "./student-page.css";
import { nextStudentMaterials } from "@/lib/lesson-check-in";
import type { SupportChoice } from "@/lib/plan-settings";

export function StudentPage({
  lesson,
  nextLessonChoice,
  preview = false,
}: {
  lesson: LessonPlan;
  nextLessonChoice?: SupportChoice;
  preview?: boolean;
}) {
  const next =
    nextLessonChoice && nextStudentMaterials(lesson, nextLessonChoice);
  const frames = next
    ? next.frames
    : lesson.sentenceFrames.filter((frame) => frame.trim());
  const words = next
    ? next.words
    : lesson.keyVocabulary.filter((word) => word.trim());
  const prompts = next || studentPrintPrompts(lesson);
  const Root = preview ? "div" : "main";
  const Heading = preview ? "h4" : "h2";
  return (
    <Root
      className="student-print"
      aria-label="Student page"
      data-next-lesson={nextLessonChoice}
    >
      <p className="student-print-kicker">
        Scaffold · {nextLessonChoice ? "Next lesson" : "My thinking"}
      </p>
      {preview ? <h3>{prompts.title}</h3> : <h1>{prompts.title}</h1>}
      <div className="student-print-name-date">
        <span>
          Name <i />
        </span>
        <span>
          Date <i />
        </span>
      </div>
      <section className="student-print-checklist">
        <Heading>Check my work</Heading>
        <ul>
          {prompts.checklist.map((item) => (
            <li key={item}>
              <span className="student-print-checkbox" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </section>
      {words.length > 0 && (
        <section className="student-print-bank">
          <Heading>Word bank</Heading>
          <ul>
            {words.map((word, index) => (
              <li key={index}>{word}</li>
            ))}
          </ul>
        </section>
      )}
      {frames.length > 0 && (
        <section className="student-print-frames">
          <Heading>Try a sentence frame</Heading>
          <p className="student-print-hint">
            {isOralStudentTask(lesson) ? "Say your idea, point to a detail, or show it." : "Write your whole sentence on the line."}
          </p>
          <ol>
            {frames.map((frame, index) => (
              <li key={index}>
                <p>{frame}</p>
                <div
                  className="student-print-writing-line"
                  aria-hidden="true"
                />
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="student-print-own-sentence">
        <Heading>Now use my own words</Heading>
        {[0, 1, 2].map((line) => (
          <div
            key={line}
            className="student-print-writing-line"
            aria-hidden="true"
          />
        ))}
      </section>
    </Root>
  );
}
