import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { Link } from "wouter";
import {
  ArrowLeft,
  BookOpen,
  ClipboardList,
  Languages,
  Plus,
  Pencil,
  Printer,
  Route,
  Trash2,
} from "lucide-react";
import type {
  LanguagePathway,
  PathwayStageId,
} from "@workspace/api-client-react";
import {
  languagePathwaySchema,
  pathwayFunctions,
  pathwayGenres,
  pathwayRoutines,
  pathwayStages,
  pathwaySubtypes,
} from "@workspace/api-zod";
import { Button } from "@/components/ui/button";
import { PersonalDetailsReview } from "@/components/PersonalDetailsReview";
import { useAccountSession } from "@/components/account-session";
import { useSavedPathways } from "@/hooks/use-saved-pathways";
import { unitPhases } from "@/data/unit-planning-preview";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import "./pathway-preview.css";

// Keep the existing stage IDs. The independent-stage label works for every genre.
export const stageName = (id: string) =>
  id === "independent"
    ? "Write my own"
    : (unitPhases.find((s) => s.id === id)?.name ?? id);
const routineName = (name: string) =>
  name === "partner rehearsal"
    ? "Partner talk and rehearsal"
    : name.charAt(0).toUpperCase() + name.slice(1);
const weekText = (weeks: number[]) =>
  weeks.length ? `Weeks ${weeks.join(", ")}` : "";

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  return (
    <div className="pathway-field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  );
}
function Weeks({
  label,
  total,
  value,
  onChange,
}: {
  label: string;
  total: number;
  value: number[];
  onChange: (weeks: number[]) => void;
}) {
  return (
    <fieldset className="pathway-weeks">
      <legend>{label}</legend>
      <div>
        {Array.from({ length: total }, (_, i) => i + 1).map((week) => (
          <label key={week}>
            <input
              type="checkbox"
              checked={value.includes(week)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...value, week].sort((a, b) => a - b)
                    : value.filter((w) => w !== week),
                )
              }
            />
            {week}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function blankPathway(setup: {
  title: string;
  gradeLevel: string;
  weeks: number;
  overview: string;
  finalTask: string;
}): LanguagePathway {
  return {
    id: crypto.randomUUID(),
    ...setup,
    sustainedObjective: "",
    functions: [],
    genre: { type: "argument", subtype: "" },
    stages: pathwayStages.map((id) => ({
      id,
      weeks: [],
      focus: "",
      heavierFrame: "",
      lighterFrame: "",
    })),
    wordBank: [],
    routines: [
      { routine: "vocabulary retrieval", why: "" },
      { routine: "partner rehearsal", why: "" },
    ],
  };
}

export function PathwayPrint({ pathway: p }: { pathway: LanguagePathway }) {
  return (
    <article className="pathway-print" aria-label="Pathway print">
      <header>
        <p>
          Scaffold · Language Pathway · {p.gradeLevel} · {p.weeks} weeks
        </p>
        <h1>{p.title}</h1>
        {p.overview && <p>{p.overview}</p>}
      </header>
      {p.sustainedObjective && (
        <p>
          <strong>Sustained objective:</strong> {p.sustainedObjective}
        </p>
      )}
      {p.finalTask && (
        <p>
          <strong>Final task:</strong> {p.finalTask}
        </p>
      )}
      <p>
        <strong>Text type:</strong> {p.genre.type}
        {p.genre.subtype && ` · ${p.genre.subtype}`}
        {p.genre.keyLanguage && ` · ${p.genre.keyLanguage}`}
        {p.functions.length > 0 && (
          <>
            {" "}
            · <strong>Language:</strong> {p.functions.join(" → ")}
          </>
        )}
      </p>
      <table>
        <thead>
          <tr>
            <th>Stage and language focus</th>
            <th>Heavier support</th>
            <th>Lighter support</th>
          </tr>
        </thead>
        <tbody>
          {p.stages.map((s, i) => (
            <tr key={s.id}>
              <th scope="row">
                {i + 1}. {stageName(s.id)}
                <small>{weekText(s.weeks)}</small>
                <p>{s.focus}</p>
              </th>
              <td>{s.heavierFrame}</td>
              <td>{s.lighterFrame}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="pathway-print-reference">
        {p.wordBank.length > 0 && (
          <section>
            <h2>Core word bank · introduced once, revisited later</h2>
            {p.stages.map((s) => {
              const words = p.wordBank.filter((w) => w.introducedAt === s.id);
              return words.length ? (
                <p key={s.id}>
                  <strong>{stageName(s.id)}:</strong>{" "}
                  {words.map((w) => w.word).join(", ")}
                </p>
              ) : null;
            })}
          </section>
        )}
        {Boolean(p.topics?.length) && (
          <section>
            <h2>Topics</h2>
            {p.topics?.map((t, i) => (
              <p key={i}>
                <strong>{t.title}</strong> · {weekText(t.weeks)}
                {t.words.length > 0 && ` · ${t.words.join(", ")}`}
              </p>
            ))}
          </section>
        )}
        <section>
          <h2>Routines throughout the unit</h2>
          {p.routines.map((r) => (
            <p key={r.routine}>
              <strong>{routineName(r.routine)}:</strong> {r.why}
            </p>
          ))}
        </section>
      </div>
    </article>
  );
}

export default function PathwayPreview() {
  const { account, units, unitsLoaded, loadUnits, saveUnit, deleteUnit } =
    useAccountSession();
  const library = useSavedPathways();
  const [setup, setSetup] = useState({
    title: "",
    gradeLevel: "Grade 5",
    weeks: 8,
    overview: "",
    finalTask: "",
  });
  const [pathway, setPathway] = useState<LanguagePathway | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [deleting, setDeleting] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (account?.id)
      void loadUnits().catch(() =>
        setError(
          "Account pathways could not load. Your browser copies are still here; try Refresh account pathways.",
        ),
      );
  }, [account?.id, loadUnits]);
  useEffect(() => {
    if (account?.id && unitsLoaded) library.merge(units, account.id);
  }, [units, unitsLoaded, account?.id, library.merge]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);

  function change(changes: Partial<LanguagePathway>) {
    setPathway((p) => p && { ...p, ...changes });
    setDirty(true);
    setStatus("");
    setError("");
  }
  function open(p: LanguagePathway | null) {
    const action = () => {
      setPathway(p && structuredClone(p));
      setDirty(false);
      setStatus("");
      setError("");
      requestAnimationFrame(() => heading.current?.focus());
    };
    if (dirty) setPendingAction(() => action);
    else action();
  }
  async function save() {
    if (!pathway || busy) return;
    const parsed = languagePathwaySchema.safeParse(pathway);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.code === "custom"
          ? parsed.error.issues[0].message
          : parsed.error.issues[0]?.path[0] === "topics"
            ? "Check each topic: give it a title and up to 8 words, with no more than 60 characters per word."
            : "Check the pathway's fields and word limits before saving.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    let localSaved = false;
    try {
      library.save(
        parsed.data,
        library.pathways.find((entry) => entry.id === parsed.data.id)
          ?.accountOwner,
        Boolean(account),
      );
      localSaved = true;
      if (account) {
        await saveUnit(parsed.data);
        library.save(parsed.data, account.id);
      }
      if (mounted.current) {
        setDirty(false);
        setStatus(
          account
            ? "Saved in this browser and to your account."
            : "Saved in this browser. Sign in and save this pathway to use it on another device.",
        );
      }
    } catch (caught) {
      if (mounted.current)
        setError(
          localSaved
            ? `A browser copy is saved. ${caught instanceof Error ? caught.message : "Could not save to your account. Try Save pathway again."}`
            : "This browser could not save the pathway. Allow browser storage and try again; keep this page open.",
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function remove() {
    if (!pathway || busy) return;
    setBusy(true);
    setError("");
    try {
      if (account) await deleteUnit(pathway.id);
      library.remove(pathway.id);
      setPathway(null);
      setDirty(false);
      setDeleting(false);
      setStatus("Pathway deleted. Your lessons are still saved.");
    } catch {
      setError(
        "Could not finish deleting this pathway. Allow browser storage, check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const p = pathway;
  return (
    <div className="pathway-page">
      {p && <PathwayPrint pathway={p} />}
      <main className="pathway-workspace" aria-labelledby="pathway-heading">
        <header className="pathway-header">
          <div>
            <p className="pathway-kicker">
              Plan across a unit <span className="pathway-badge">Preview</span>
            </p>
            <h1 id="pathway-heading" ref={heading} tabIndex={-1}>
              Your language <span>pathway</span>
            </h1>
            <p>
              Keep the language connected, from first conversations to
              independent work.
            </p>
          </div>
          <Link href="/planner" className="pathway-back">
            <ArrowLeft size={16} aria-hidden="true" /> Lesson planner
          </Link>
        </header>
        <p className="pathway-note">
          A teacher-written starting point. Choose support from classroom
          evidence; a week or stage alone does not show readiness. Paper pilot
          notes stay on paper.
        </p>
        {status && (
          <p role="status" className="pathway-status">
            {status}
          </p>
        )}
        {error && (
          <p role="alert" className="pathway-error">
            {error}
          </p>
        )}
        <details
          className="pathway-library"
          open={!p && library.pathways.length > 0}
        >
          <summary>
            <BookOpen size={18} aria-hidden="true" /> Saved pathways (
            {library.pathways.length})
          </summary>
          <div>
            {library.pathways.length ? (
              <ul>
                {library.pathways.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => open(entry.pathway)}
                    >
                      {entry.title}
                      <small>
                        {entry.gradeLevel} · {entry.pathway.weeks} weeks
                        {entry.pendingSync
                          ? " · Save again to sync"
                          : entry.accountOwner
                            ? " · Account copy"
                            : " · In this browser"}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Your saved pathways will appear here.</p>
            )}
            {account && (
              <Button
                variant="ghost"
                onClick={() =>
                  void loadUnits()
                    .then(() => setError(""))
                    .catch(() =>
                      setError("Could not load account pathways. Try again."),
                    )
                }
              >
                Refresh account pathways
              </Button>
            )}
          </div>
        </details>
        {!p ? (
          <section className="pathway-section">
            <h2>
              <Route size={21} aria-hidden="true" /> Start with your unit
            </h2>
            <p>
              Five things to begin. Add the language, words and routines in the
              next step.
            </p>
            <form
              className="pathway-grid"
              onSubmit={(e) => {
                e.preventDefault();
                setPathway(
                  blankPathway({ ...setup, title: setup.title.trim() }),
                );
                setDirty(true);
                setStatus("");
                requestAnimationFrame(() => heading.current?.focus());
              }}
            >
              <Field label="Unit title">
                <input
                  required
                  maxLength={200}
                  value={setup.title}
                  onChange={(e) =>
                    setSetup({ ...setup, title: e.target.value })
                  }
                />
              </Field>
              <div className="pathway-grid">
                <Field label="Grade">
                  <select
                    value={setup.gradeLevel}
                    onChange={(e) =>
                      setSetup({ ...setup, gradeLevel: e.target.value })
                    }
                  >
                    {[
                      "Kindergarten",
                      ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`),
                    ].map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Number of weeks">
                  <input
                    required
                    type="number"
                    min={1}
                    max={8}
                    value={setup.weeks}
                    onChange={(e) =>
                      setSetup({ ...setup, weeks: Number(e.target.value) })
                    }
                  />
                </Field>
              </div>
              <Field label="What will students learn?">
                <textarea
                  required
                  maxLength={2000}
                  value={setup.overview}
                  onChange={(e) =>
                    setSetup({ ...setup, overview: e.target.value })
                  }
                />
              </Field>
              <Field label="Final task">
                <textarea
                  required
                  maxLength={500}
                  value={setup.finalTask}
                  onChange={(e) =>
                    setSetup({ ...setup, finalTask: e.target.value })
                  }
                />
              </Field>
              <div className="pathway-wide">
                <Button type="submit">Build my pathway</Button>
                <p className="pathway-hint">
                  This opens an editable pathway. Nothing is saved yet.
                </p>
              </div>
            </form>
          </section>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={busy}>
              <div className="pathway-toolbar">
                <div>
                  <Button type="submit" disabled={busy}>
                    {busy ? "Saving…" : "Save pathway"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => window.print()}
                  >
                    <Printer size={17} aria-hidden="true" /> Print pathway
                  </Button>
                </div>
                <div>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => open(null)}
                  >
                    New pathway
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setDeleting(true)}
                  >
                    <Trash2 size={16} aria-hidden="true" /> Delete
                  </Button>
                </div>
              </div>
              <p className="pathway-hint">
                {dirty ? "Changes not yet saved. " : ""}
                {account
                  ? "Saving syncs this pathway to your account."
                  : "Saving keeps a copy in this browser. Use Sign in above for account saving."}
              </p>
              <section className="pathway-section">
                <h2 className="pathway-goal">
                  <Pencil size={21} aria-hidden="true" /> The whole unit
                </h2>
                <div className="pathway-grid">
                  <Field label="Unit title">
                    <input
                      required
                      maxLength={200}
                      value={p.title}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </Field>
                  <div className="pathway-grid">
                    <Field label="Grade">
                      <input
                        required
                        maxLength={50}
                        value={p.gradeLevel}
                        onChange={(e) => change({ gradeLevel: e.target.value })}
                      />
                    </Field>
                    <Field label="Number of weeks">
                      <input
                        required
                        type="number"
                        min={1}
                        max={8}
                        value={p.weeks}
                        onChange={(e) => {
                          const weeks = Number(e.target.value);
                          change({
                            weeks,
                            stages: p.stages.map((s) => ({
                              ...s,
                              weeks: s.weeks.filter((w) => w <= weeks),
                            })),
                            topics: p.topics?.map((t) => ({
                              ...t,
                              weeks: t.weeks.filter((w) => w <= weeks),
                            })),
                          });
                        }}
                      />
                    </Field>
                  </div>
                  <Field label="Unit summary (up to 2,000 characters)">
                    <textarea
                      maxLength={2000}
                      value={p.overview}
                      onChange={(e) => change({ overview: e.target.value })}
                    />
                  </Field>
                  <Field label="Final task">
                    <textarea
                      maxLength={500}
                      value={p.finalTask}
                      onChange={(e) => change({ finalTask: e.target.value })}
                    />
                  </Field>
                  <div className="pathway-wide">
                    <Field label="Sustained language objective">
                      <textarea
                        maxLength={500}
                        placeholder="One or two sentences for the whole unit"
                        value={p.sustainedObjective}
                        onChange={(e) =>
                          change({ sustainedObjective: e.target.value })
                        }
                      />
                    </Field>
                  </div>
                </div>
                <PersonalDetailsReview
                  fields={[
                    {
                      id: "overview",
                      label: "Unit summary",
                      value: p.overview,
                    },
                  ]}
                  onChange={(_, value) => change({ overview: value })}
                />
                <p className="pathway-hint">
                  Please leave out student names and personal details. The
                  browser check is an aid, not a guarantee, and does not block
                  saving.
                </p>
              </section>
              <section className="pathway-section">
                <h2 className="pathway-language">
                  <Languages size={21} aria-hidden="true" /> Language across the
                  unit
                </h2>
                <div className="pathway-grid">
                  <Field label="Text type">
                    <select
                      value={p.genre.type}
                      onChange={(e) =>
                        change({
                          genre: {
                            ...p.genre,
                            type: e.target
                              .value as LanguagePathway["genre"]["type"],
                            subtype: "",
                          },
                        })
                      }
                    >
                      {pathwayGenres.map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Kind of text">
                    <select
                      value={p.genre.subtype}
                      onChange={(e) =>
                        change({
                          genre: {
                            ...p.genre,
                            subtype: e.target
                              .value as LanguagePathway["genre"]["subtype"],
                          },
                        })
                      }
                    >
                      <option value="">Choose a kind</option>
                      {pathwaySubtypes[p.genre.type].map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  </Field>
                  <div className="pathway-wide">
                    <Field label="Key language for this text type">
                      <textarea
                        maxLength={500}
                        value={p.genre.keyLanguage ?? ""}
                        onChange={(e) =>
                          change({
                            genre: { ...p.genre, keyLanguage: e.target.value },
                          })
                        }
                      />
                    </Field>
                  </div>
                </div>
                <fieldset className="pathway-functions">
                  <legend>
                    Language functions · choose up to 3 in the order you need
                    them
                  </legend>
                  {pathwayFunctions.map((f) => (
                    <label key={f}>
                      <input
                        type="checkbox"
                        checked={p.functions.includes(f)}
                        disabled={
                          !p.functions.includes(f) && p.functions.length >= 3
                        }
                        onChange={(e) =>
                          change({
                            functions: e.target.checked
                              ? [...p.functions, f]
                              : p.functions.filter((v) => v !== f),
                          })
                        }
                      />
                      {f}
                    </label>
                  ))}
                  {p.functions.length > 0 && <p>{p.functions.join(" → ")}</p>}
                </fieldset>
              </section>
              <section className="pathway-section">
                <h2 className="pathway-flow">
                  <Route size={21} aria-hidden="true" /> Five connected stages
                </h2>
                <p>
                  Choose the weeks, focus and support for each stage. Leave
                  frames blank where they are not needed.
                </p>
                {p.stages.map((s, index) => {
                  const update = (patch: Partial<typeof s>) =>
                    change({
                      stages: p.stages.map((v, i) =>
                        i === index ? { ...v, ...patch } : v,
                      ),
                    });
                  return (
                    <details
                      className="pathway-stage"
                      key={s.id}
                      open={index === 0}
                    >
                      <summary>
                        <span>{index + 1}</span>
                        {stageName(s.id)}
                        <small>{weekText(s.weeks)}</small>
                      </summary>
                      <div>
                        <Weeks
                          label={`${stageName(s.id)} · weeks`}
                          total={p.weeks}
                          value={s.weeks}
                          onChange={(weeks) => update({ weeks })}
                        />
                        <Field label={`${stageName(s.id)} · language focus`}>
                          <textarea
                            maxLength={300}
                            value={s.focus}
                            onChange={(e) => update({ focus: e.target.value })}
                          />
                        </Field>
                        <div className="pathway-grid">
                          <Field label={`${stageName(s.id)} · heavier frame`}>
                            <textarea
                              maxLength={500}
                              value={s.heavierFrame}
                              onChange={(e) =>
                                update({ heavierFrame: e.target.value })
                              }
                            />
                          </Field>
                          <Field label={`${stageName(s.id)} · lighter frame`}>
                            <textarea
                              maxLength={500}
                              placeholder="A shorter frame, word list only, or leave blank"
                              value={s.lighterFrame}
                              onChange={(e) =>
                                update({ lighterFrame: e.target.value })
                              }
                            />
                          </Field>
                        </div>
                      </div>
                    </details>
                  );
                })}
              </section>
              <section className="pathway-section">
                <h2 className="pathway-materials">
                  <ClipboardList size={21} aria-hidden="true" /> Core word bank{" "}
                  <small>{p.wordBank.length}/20</small>
                </h2>
                <p>
                  Introduce each word once, then revisit it in later stages.
                </p>
                {p.wordBank.map((w, i) => (
                  <div className="pathway-word-row" key={i}>
                    <Field label={`Core word ${i + 1}`}>
                      <input
                        required
                        maxLength={60}
                        value={w.word}
                        onChange={(e) =>
                          change({
                            wordBank: p.wordBank.map((v, n) =>
                              n === i ? { ...v, word: e.target.value } : v,
                            ),
                          })
                        }
                      />
                    </Field>
                    <Field label={`Introduce word ${i + 1} at`}>
                      <select
                        value={w.introducedAt}
                        onChange={(e) =>
                          change({
                            wordBank: p.wordBank.map((v, n) =>
                              n === i
                                ? {
                                    ...v,
                                    introducedAt: e.target
                                      .value as PathwayStageId,
                                  }
                                : v,
                            ),
                          })
                        }
                      >
                        {pathwayStages.map((id) => (
                          <option key={id} value={id}>
                            {stageName(id)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Remove core word ${i + 1}`}
                      onClick={() =>
                        change({
                          wordBank: p.wordBank.filter((_, n) => n !== i),
                        })
                      }
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  disabled={p.wordBank.length >= 20}
                  onClick={() =>
                    change({
                      wordBank: [
                        ...p.wordBank,
                        { word: "", introducedAt: "field" },
                      ],
                    })
                  }
                >
                  <Plus size={16} aria-hidden="true" /> Add core word
                </Button>
              </section>
              <section className="pathway-section">
                <h2>
                  <BookOpen size={21} aria-hidden="true" /> Topics{" "}
                  <small>Optional · up to 3</small>
                </h2>
                <p>
                  Use these when the topic changes during the unit. Keep topic
                  words separate from the core word bank.
                </p>
                {p.topics?.map((t, i) => {
                  const update = (patch: Partial<typeof t>) =>
                    change({
                      topics: p.topics?.map((v, n) =>
                        n === i ? { ...v, ...patch } : v,
                      ),
                    });
                  return (
                    <fieldset className="pathway-topic" key={i}>
                      <legend>Topic {i + 1}</legend>
                      <Field label={`Topic ${i + 1} title`}>
                        <input
                          required
                          maxLength={100}
                          value={t.title}
                          onChange={(e) => update({ title: e.target.value })}
                        />
                      </Field>
                      <Weeks
                        label={`Topic ${i + 1} weeks`}
                        total={p.weeks}
                        value={t.weeks}
                        onChange={(weeks) => update({ weeks })}
                      />
                      <Field
                        label={`Topic ${i + 1} words (one per line, up to 8)`}
                      >
                        <textarea
                          value={t.words.join("\n")}
                          maxLength={487}
                          onChange={(e) =>
                            update({
                              words:
                                e.target.value === ""
                                  ? []
                                  : e.target.value.split("\n"),
                            })
                          }
                        />
                      </Field>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          change({
                            topics: p.topics?.filter((_, n) => n !== i),
                          })
                        }
                      >
                        Remove topic {i + 1}
                      </Button>
                    </fieldset>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  disabled={(p.topics?.length ?? 0) >= 3}
                  onClick={() =>
                    change({
                      topics: [
                        ...(p.topics ?? []),
                        { title: "", weeks: [], words: [] },
                      ],
                    })
                  }
                >
                  <Plus size={16} aria-hidden="true" /> Add topic
                </Button>
              </section>
              <section className="pathway-section">
                <h2>
                  <ClipboardList size={21} aria-hidden="true" /> Steady routines{" "}
                  <small>Choose 2 or 3</small>
                </h2>
                {p.routines.map((r, i) => (
                  <div className="pathway-routine" key={i}>
                    <Field label={`Routine ${i + 1}`}>
                      <select
                        value={r.routine}
                        onChange={(e) =>
                          change({
                            routines: p.routines.map((v, n) =>
                              n === i
                                ? {
                                    ...v,
                                    routine: e.target.value as typeof r.routine,
                                  }
                                : v,
                            ),
                          })
                        }
                      >
                        {pathwayRoutines.map((name) => (
                          <option
                            key={name}
                            value={name}
                            disabled={p.routines.some(
                              (v, n) => n !== i && v.routine === name,
                            )}
                          >
                            {routineName(name)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={`Why routine ${i + 1} helps`}>
                      <textarea
                        maxLength={300}
                        placeholder="One sentence about why this helps your class"
                        value={r.why}
                        onChange={(e) =>
                          change({
                            routines: p.routines.map((v, n) =>
                              n === i ? { ...v, why: e.target.value } : v,
                            ),
                          })
                        }
                      />
                    </Field>
                    {p.routines.length > 2 && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          change({
                            routines: p.routines.filter((_, n) => n !== i),
                          })
                        }
                      >
                        Remove routine {i + 1}
                      </Button>
                    )}
                  </div>
                ))}
                {p.routines.length < 3 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      change({
                        routines: [
                          ...p.routines,
                          {
                            routine: pathwayRoutines.find(
                              (name) =>
                                !p.routines.some((r) => r.routine === name),
                            )!,
                            why: "",
                          },
                        ],
                      })
                    }
                  >
                    <Plus size={16} aria-hidden="true" /> Add third routine
                  </Button>
                )}
              </section>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save pathway"}
              </Button>
            </fieldset>
          </form>
        )}
        <AlertDialog
          open={Boolean(pendingAction)}
          onOpenChange={(open) => {
            if (!open) setPendingAction(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Leave these changes?</AlertDialogTitle>
              <AlertDialogDescription>
                Changes since your last save will be lost. Keep editing to save
                them first.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  pendingAction?.();
                  setPendingAction(null);
                }}
              >
                Leave changes
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog
          open={deleting}
          onOpenChange={(open) => {
            if (!busy) setDeleting(open);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this pathway?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes the pathway from this browser
                {account ? " and your signed-in account" : ""}. Your lessons
                stay saved and are unlinked from this pathway. This can’t be
                undone.
              </AlertDialogDescription>
              {error && <p role="alert">{error}</p>}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>
                Keep pathway
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={busy}
                onClick={(e) => {
                  e.preventDefault();
                  void remove();
                }}
              >
                {busy ? "Deleting…" : "Delete pathway"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
    </div>
  );
}
