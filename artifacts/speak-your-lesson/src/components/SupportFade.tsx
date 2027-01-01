import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ClipboardPaste,
  Languages,
  Pause,
  PencilLine,
  Play,
  Route,
} from "lucide-react";
import { useSupportFade } from "@/hooks/use-support-fade";
import "./support-fade.css";

/** Words Scaffold supplies, or words the student supplies. */
type Part = { by: "scaffold" | "student"; text: string };

// Follows the fading plan in the prepared Grade 4 sample (data/demo-lesson.ts):
// the complete frame, then a short prompt, then no support. Fictional content.
// The three are close in length so the card keeps its shape between stages.
const stages: { label: string; note: string; parts: Part[] }[] = [
  {
    label: "Frame",
    note: "The frame gives the language. The idea stays with the student.",
    parts: [
      { by: "scaffold", text: "This action reveals" },
      { by: "student", text: "loyalty" },
      { by: "scaffold", text: "because the text says" },
      { by: "student", text: "he turned back for his brother." },
    ],
  },
  {
    label: "Prompt",
    note: "The full frame comes away. A short prompt is enough support.",
    parts: [
      { by: "scaffold", text: "What does this reveal? Which detail?" },
      { by: "student", text: "He is loyal. He turned back for his brother." },
    ],
  },
  {
    label: "On their own",
    note: "Students make the connection themselves. The support is gone.",
    parts: [
      {
        by: "student",
        text: "He could have kept running, but he turned back. That shows loyalty.",
      },
    ],
  },
];

const planItems = [
  { label: "Learning goal", icon: PencilLine, section: "goal" },
  { label: "Language objective", icon: Languages, section: "language" },
  { label: "Sentence frames", icon: ClipboardPaste, section: "materials" },
  { label: "Teacher moves", icon: Route, section: "flow" },
];

/** Level planks and evenly spaced poles. `until` is the last stage each still stands. */
const poles = [
  { at: "start", until: 1 },
  { at: "inner-start", until: 0 },
  { at: "inner-end", until: 0 },
  { at: "end", until: 1 },
];
const planks = [
  { at: "low", until: 0 },
  { at: "middle", until: 1 },
  { at: "top", until: 0 },
];

function Scaffolding({ stage }: { stage: number }) {
  return (
    <div className="scaffolding" aria-hidden="true">
      {poles.map(({ at, until }, i) => (
        <span key={at} className={`pole pole--${at}`} data-standing={stage <= until}
          style={{ "--order": i } as CSSProperties} />
      ))}
      {planks.map(({ at, until }, i) => (
        <span key={at} className={`plank plank--${at}`} data-standing={stage <= until}
          style={{ "--order": 4 + i * 2 } as CSSProperties} />
      ))}
      <span className="ground" />
    </div>
  );
}

export function SupportFade() {
  const cardRef = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const { stage, playing, choose, toggle } = useSupportFade(stages.length, seen);

  useEffect(() => {
    if (!cardRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.35 },
    );
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <aside className="support-fade" aria-label="Sample lesson plan preview">
      <Scaffolding stage={stage} />

      <div ref={cardRef} className="support-fade__card">
        <div className="support-fade__header">
          <div>
            <p className="support-fade__sample">Grade 4 reading sample</p>
            <h2>Fading support</h2>
          </div>
          <button type="button" className="support-fade__play" onClick={toggle}>
            {playing ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="support-fade__play-label">{playing ? "Pause" : "Play"}</span>
          </button>
        </div>

        <div className="support-fade__stages" role="group" aria-label="Amount of support">
          {stages.map((item, i) => (
            <button key={item.label} type="button" aria-pressed={stage === i} onClick={() => choose(i)}>
              {item.label}
            </button>
          ))}
        </div>

        {/* Every stage shares one grid cell, so the card never changes height. */}
        <div className="support-fade__examples">
          {stages.map((item, i) => {
            let word = 0;
            return (
              <div key={item.label} data-on={stage === i} aria-hidden={stage !== i}>
                <p className="support-fade__sentence">
                  {item.parts.map((part, p) => (
                    <Fragment key={p}>
                      {p > 0 && " "}
                      <span className={`by-${part.by}`}>
                        <span className="sr-only">
                          {part.by === "scaffold" ? "Scaffold gives: " : "Student says: "}
                        </span>
                        {part.text.split(" ").map((text, w) => (
                          <span key={w} className="word" style={{ "--word": word++ } as CSSProperties}>
                            {w > 0 && " "}
                            {text}
                          </span>
                        ))}
                      </span>
                    </Fragment>
                  ))}
                </p>
                <p className="support-fade__note">{item.note}</p>
              </div>
            );
          })}
        </div>

        <p className="support-fade__key" aria-hidden="true">
          <span className="key-scaffold">Scaffold gives</span>
          <span className="key-student">Student says</span>
        </p>

        <div className="support-fade__plan">
          <h3>Your plan includes</h3>
          <ul>
            {planItems.map(({ label, icon: Icon, section }) => (
              <li key={label}>
                <span className={`icon icon--${section}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
