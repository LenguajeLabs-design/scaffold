import type { LessonPlan } from "@workspace/api-client-react";
import "./student-page.css";

/** Prints only materials already supplied in the plan, without adding answers or inferred tasks. */
export function StudentPage({ lesson }: { lesson: LessonPlan }) {
  const frames = lesson.sentenceFrames.filter((frame) => frame.trim());
  const words = lesson.keyVocabulary.filter((word) => word.trim());
  return (
    <article className="student-print" aria-label="Student page">
      <h1>{lesson.title}</h1>
      {frames.length > 0 && (
        <section>
          <h2>Sentence frames</h2>
          <ol>
            {frames.map((frame, index) => (
              <li key={index}>{frame}</li>
            ))}
          </ol>
        </section>
      )}
      {words.length > 0 && (
        <section>
          <h2>Word bank</h2>
          <ul>
            {words.map((word, index) => (
              <li key={index}>{word}</li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
