import type { LessonXray as Xray } from "@workspace/api-client-react";
import { ClipboardList } from "lucide-react";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import {
  PRINTABLE_LABELS,
  XRAY_TITLE,
  formatLessonXrayForCopy,
  quoteLines,
  readLessonXray,
} from "@/lib/lesson-xray";
import "./lesson-xray.css";

export function LessonXray({
  value,
  isEditing = false,
  onChange,
  onCopy,
  copied = false,
  print = false,
}: {
  value: unknown;
  isEditing?: boolean;
  onChange?: (value: Xray) => void;
  onCopy?: (text: string) => void;
  copied?: boolean;
  print?: boolean;
}) {
  const xray = readLessonXray(value, isEditing);
  if (!xray) return null;
  const id = print ? "lesson-xray-print" : "lesson-xray";
  return (
    <section id={id} className="lesson-xray" aria-labelledby={`${id}-heading`}>
      <header>
        <h2 id={`${id}-heading`}>
          {!print && <ClipboardList size={22} aria-hidden="true" />}
          {XRAY_TITLE}
        </h2>
        {onCopy && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => onCopy(formatLessonXrayForCopy(xray))}
          >
            {copied ? "Copied" : "Copy language demands"}
          </Button>
        )}
      </header>
      <p className="lesson-xray-note">
        Likely demands from your lesson text, not observations of learners.
      </p>
      {isEditing && (
        <p className="lesson-xray-note">
          Edit the interpretation or suggested move below. Quotes keep the
          wording of the lesson you submitted. Cleared entries are removed when
          you choose Done.
        </p>
      )}
      <ol className="lesson-xray-demands">
        {xray.demands.map((demand, i) => (
          <li key={demand.id}>
            {isEditing && onChange ? (
              <Textarea
                aria-label={`Edit language demand ${i + 1}`}
                maxLength={160}
                value={demand.description}
                onChange={(event) =>
                  onChange({
                    ...xray,
                    demands: xray.demands.map((item, index) =>
                      index === i
                        ? { ...item, description: event.target.value }
                        : item,
                    ),
                  })
                }
              />
            ) : (
              <p className="lesson-xray-demand">{demand.description}</p>
            )}
            <p className="lesson-xray-modes">{demand.modes.join(" · ")}</p>
            <blockquote>
              <p>{demand.sourceQuote}</p>
              <p className="lesson-xray-source">
                {quoteLines(demand)} of your pasted lesson
              </p>
            </blockquote>
          </li>
        ))}
      </ol>
      <h3>Suggested moves</h3>
      <ol className="lesson-xray-moves">
        {xray.moves.map((move, i) => (
          <li key={i}>
            {isEditing && onChange ? (
              <>
                <label>
                  Move {i + 1}
                  <Textarea
                    aria-label={`Edit language move ${i + 1}`}
                    maxLength={300}
                    value={move.action}
                    onChange={(event) =>
                      onChange({
                        ...xray,
                        moves: xray.moves.map((item, index) =>
                          index === i
                            ? { ...item, action: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  Why
                  <Textarea
                    aria-label={`Edit language move ${i + 1} why`}
                    maxLength={240}
                    value={move.why}
                    onChange={(event) =>
                      onChange({
                        ...xray,
                        moves: xray.moves.map((item, index) =>
                          index === i
                            ? { ...item, why: event.target.value }
                            : item,
                        ),
                      })
                    }
                  />
                </label>
              </>
            ) : (
              <>
                <p>
                  <strong>{move.action}</strong>
                </p>
                <p>Why: {move.why}</p>
              </>
            )}
            {move.printables.length > 0 && (
              <p className="lesson-xray-materials">
                Student page:{" "}
                {move.printables
                  .map((item) => PRINTABLE_LABELS[item])
                  .join(" · ")}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
