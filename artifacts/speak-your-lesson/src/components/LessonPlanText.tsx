import { Fragment } from "react";

type Line = {
  kind: "phase" | "label" | "bullet" | "number" | "plain";
  text: string;
  number?: number;
};

function parse(raw: string): Line {
  const text = raw.trim();
  if (/^Phase\s+\d+\s*[:—–-]\s*\S/i.test(text)) return { kind: "phase", text };
  if (/^[•*\-]\s+/.test(text))
    return { kind: "bullet", text: text.replace(/^[•*\-]\s+/, "") };
  const n = text.match(/^(\d+)\.\s+(.+)/);
  if (n) return { kind: "number", number: Number(n[1]), text: n[2] };
  if (/^[A-Z][^:]{0,110}:$/.test(text)) return { kind: "label", text };
  return { kind: "plain", text };
}

function Inline({ text }: { text: string }) {
  const label = text.match(
    /^((?:Say|Teacher says|Partner says|Teacher move|Student move|Student ownership|Teacher look-fors|Setup|Debrief|Share|Directions|Success criteria|Content|Language|Independence|Option [A-Z])(?:\s*\([^\n:]*\))?):\s+(.+)$/i,
  );
  return label ? (
    <>
      <strong>{label[1]}:</strong> {label[2]}
    </>
  ) : (
    <>{text}</>
  );
}

/** Present explicit phases and list markers without interpreting or rewriting their content. */
export function LessonPlanText({
  text,
  headingLevel = 5,
}: {
  text: string;
  headingLevel?: 3 | 4 | 5;
}) {
  const Heading = ({ 3: "h3", 4: "h4", 5: "h5" } as const)[headingLevel];
  const blocks = text.split(/\n\s*\n/).filter((block) => block.trim());
  return (
    <div className="lesson-plan-text">
      {blocks.map((block, index) => {
        const lines = block
          .split("\n")
          .filter((line) => line.trim())
          .map(parse);
        const nodes = [];
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (line.kind === "phase") {
            nodes.push(
              <Heading key={i} className="lesson-plan-phase">
                {line.text}
              </Heading>,
            );
            continue;
          }
          if (line.kind === "label") {
            nodes.push(
              <p key={i} className="lesson-plan-label">
                <strong>{line.text}</strong>
              </p>,
            );
            continue;
          }
          if (line.kind === "bullet" || line.kind === "number") {
            const group = [line];
            const key = i;
            while (lines[i + 1]?.kind === line.kind) group.push(lines[++i]);
            const leadIn = group[group.length - 1].text.endsWith(":")
              ? "lesson-plan-lead-in"
              : undefined;
            nodes.push(
              line.kind === "number" ? (
                <ol key={key} start={line.number} className={leadIn}>
                  {group.map((item, n) => (
                    <li
                      key={n}
                      value={item.number}
                      className={
                        item.text.endsWith(":")
                          ? "lesson-plan-lead-in"
                          : undefined
                      }
                    >
                      <Inline text={item.text} />
                    </li>
                  ))}
                </ol>
              ) : (
                <ul key={key} className={leadIn}>
                  {group.map((item, n) => (
                    <li key={n}>
                      <Inline text={item.text} />
                    </li>
                  ))}
                </ul>
              ),
            );
          } else
            nodes.push(
              <p
                key={i}
                className={
                  /^(?:Say|Teacher says|Partner says):/i.test(line.text)
                    ? "lesson-plan-say"
                    : undefined
                }
              >
                <Inline text={line.text} />
              </p>,
            );
        }
        return <Fragment key={index}>{nodes}</Fragment>;
      })}
    </div>
  );
}
