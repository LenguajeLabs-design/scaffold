import type { LessonPlan } from "@workspace/api-client-react";
import { studentPrintPrompts } from "@/lib/lesson-print-presentation";
import "./student-page.css";

export function StudentPage({ lesson }: { lesson: LessonPlan }) {
  const frames = lesson.sentenceFrames.filter((frame) => frame.trim());
  const words = lesson.keyVocabulary.filter((word) => word.trim());
  const prompts = studentPrintPrompts(lesson);
  return (
    <article className="student-print" aria-label="Student page">
      <p className="student-print-kicker">Scaffold · My thinking</p>
      <h1>{prompts.title}</h1>
      <div className="student-print-name-date">
        <span>
          Name <i />
        </span>
        <span>
          Date <i />
        </span>
      </div>
      <section className="student-print-checklist">
        <h2>Check my work</h2>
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
          <h2>Word bank</h2>
          <ul>
            {words.map((word, index) => (
              <li key={index}>{word}</li>
            ))}
          </ul>
        </section>
      )}
      {frames.length > 0 && (
        <section className="student-print-frames">
          <h2>Try a sentence frame</h2>
          <p className="student-print-hint">
            Write your whole sentence on the line.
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
        <h2>Now use my own words</h2>
        {[0, 1, 2].map((line) => (
          <div
            key={line}
            className="student-print-writing-line"
            aria-hidden="true"
          />
        ))}
      </section>
    </article>
  );
}
