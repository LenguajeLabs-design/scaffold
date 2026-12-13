import { useEffect, useId, useRef, useState } from "react";
import { Camera, FileText, MessageCircleQuestion, Quote } from "lucide-react";
import {
  askPathwayQuestions,
  draftPathway,
  type PathwayDraft,
  type PathwayQuestions,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { PersonalDetailsReview } from "@/components/PersonalDetailsReview";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { useAccountSession } from "@/components/account-session";
import { getStoredAccessCode } from "@/hooks/use-access-code";
import { generationErrorMessage } from "@/lib/generation-error";
import {
  CURRICULUM_TEXT_MAX,
  CurriculumReadError,
  curriculumTooLong,
  readCurriculumFile,
  readPhotos,
} from "@/lib/curriculum-reader";

const OWN = "__own__";
const grades = [
  "Kindergarten",
  ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`),
];

/**
 * Scaffold asks, the teacher decides: add curriculum → check what was read →
 * answer a few questions → get a labeled draft. Files and photos are read on
 * this device; only the reviewed text is sent, and it is never saved.
 */
export function CurriculumDraft({
  onDraft,
  onCancel,
}: {
  onDraft: (draft: PathwayDraft) => void;
  onCancel: () => void;
}) {
  const { account, signIn } = useAccountSession();
  const [step, setStep] = useState<"add" | "check" | "questions">("add");
  const [setup, setSetup] = useState({
    title: "",
    gradeLevel: "Grade 5",
    weeks: 8,
    classProfile: "",
  });
  const [text, setText] = useState("");
  const [reading, setReading] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [questions, setQuestions] = useState<PathwayQuestions | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  const ids = { text: useId(), profile: useId(), title: useId(), grade: useId(), weeks: useId() };
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    requestAnimationFrame(() => heading.current?.focus());
  }, [step]);

  async function addFiles(files: FileList | null, asPhotos = false) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    const parts: string[] = [];
    try {
      const list = Array.from(files);
      if (asPhotos) parts.push(await readPhotos(list, setReading));
      else for (const file of list) parts.push(await readCurriculumFile(file, setReading));
      const added = parts.filter(Boolean).join("\n\n");
      if (!added)
        throw new CurriculumReadError("Scaffold couldn't find any text there. Try another file, a clearer photo, or paste the text.");
      setText((current) => (current.trim() ? `${current.trim()}\n\n${added}` : added));
    } catch (caught) {
      setError(
        caught instanceof CurriculumReadError
          ? caught.message
          : "That file couldn't be read here. Try another file, or paste the text.",
      );
    } finally {
      setReading("");
      setBusy(false);
    }
  }

  const body = () => ({
    curriculumText: text.trim(),
    title: setup.title.trim() || undefined,
    gradeLevel: setup.gradeLevel,
    weeks: setup.weeks,
    classProfile: setup.classProfile.trim() || undefined,
    accessCode: getStoredAccessCode() || undefined,
  });

  async function ask() {
    setBusy(true);
    setError("");
    const request = new AbortController();
    controller.current = request;
    try {
      const result = await askPathwayQuestions(body(), { signal: request.signal });
      setQuestions(result);
      setChoices({});
      setOwn({});
      setStep("questions");
    } catch (caught) {
      if (!request.signal.aborted) setError(generationErrorMessage(caught));
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  async function draft() {
    if (!questions) return;
    setBusy(true);
    setError("");
    const request = new AbortController();
    controller.current = request;
    const answers = questions.questions
      .map((q) => ({
        question: q.question,
        answer: (choices[q.id] === OWN ? own[q.id] ?? "" : choices[q.id] ?? "").trim().slice(0, 400),
      }))
      .filter((a) => a.answer);
    try {
      onDraft(await draftPathway({ ...body(), answers }, { signal: request.signal }));
    } catch (caught) {
      if (!request.signal.aborted) {
        setError(generationErrorMessage(caught));
        setBusy(false);
      }
    }
  }

  const tooLong = curriculumTooLong(text);
  const signInPanel = !account && (
    <div className="pathway-signin">
      <p>Sign in with Google so Scaffold can read your curriculum. It uses your daily drafting allowance.</p>
      <GoogleSignInButton
        onCredential={(credential) =>
          void signIn(credential).catch((caught) =>
            setError(caught instanceof Error ? caught.message : "Sign-in didn't finish. Try again."),
          )
        }
      />
    </div>
  );
  const status = (busy || reading) && (
    <p role="status" className="pathway-status">
      {reading || (step === "questions" ? "Drafting your pathway from your answers… This can take a minute." : "Reading your curriculum and choosing questions…")}
    </p>
  );
  const alert = error && (
    <p role="alert" className="pathway-error">
      {error}
    </p>
  );

  if (step === "add")
    return (
      <section className="pathway-section" aria-labelledby="draft-heading">
        <p className="pathway-step">Step 1 of 3</p>
        <h2 id="draft-heading" ref={heading} tabIndex={-1}>
          <FileText size={21} aria-hidden="true" /> Add your curriculum
        </h2>
        <p>
          Add your unit plan, standards or curriculum pages. Scaffold reads them
          on this device: your files and photos are never uploaded or saved.
        </p>
        <div className="pathway-upload">
          <label className="pathway-upload-button">
            <FileText size={18} aria-hidden="true" /> Choose files
            <input
              type="file"
              multiple
              accept=".docx,.pdf,.txt,.md,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*"
              disabled={busy}
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
          <label className="pathway-upload-button">
            <Camera size={18} aria-hidden="true" /> Take or choose photos
            <input
              type="file"
              multiple
              accept="image/*"
              capture="environment"
              disabled={busy}
              onChange={(e) => {
                void addFiles(e.target.files, true);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <p className="pathway-hint">
          Word (.docx), PDF, text files or photos. For photos, hold the phone
          straight over the page in good light. Photos are read in English.
        </p>
        <div className="pathway-field">
          <label htmlFor={ids.text}>Or paste your curriculum here</label>
          <textarea
            id={ids.text}
            className="pathway-curriculum"
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            placeholder="Unit overview, standards, learning goals, final task…"
          />
          <Counter value={text.length} max={CURRICULUM_TEXT_MAX} over={tooLong} />
        </div>
        <div className="pathway-grid">
          <div className="pathway-field">
            <label htmlFor={ids.title}>Unit title (optional)</label>
            <input
              id={ids.title}
              maxLength={200}
              value={setup.title}
              onChange={(e) => setSetup({ ...setup, title: e.target.value })}
            />
          </div>
          <div className="pathway-grid">
            <div className="pathway-field">
              <label htmlFor={ids.grade}>Grade</label>
              <select
                id={ids.grade}
                value={setup.gradeLevel}
                onChange={(e) => setSetup({ ...setup, gradeLevel: e.target.value })}
              >
                {grades.map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="pathway-field">
              <label htmlFor={ids.weeks}>Number of weeks</label>
              <input
                id={ids.weeks}
                type="number"
                min={1}
                max={8}
                value={setup.weeks}
                onChange={(e) =>
                  setSetup({ ...setup, weeks: Math.min(8, Math.max(1, Number(e.target.value) || 1)) })
                }
              />
            </div>
          </div>
          <div className="pathway-field pathway-wide">
            <label htmlFor={ids.profile}>Your class's language (optional)</label>
            <textarea
              id={ids.profile}
              maxLength={600}
              value={setup.classProfile}
              placeholder="For example: most students are new to English and speak Arabic or Mandarin; a few read and write confidently."
              onChange={(e) => setSetup({ ...setup, classProfile: e.target.value })}
            />
            <p className="pathway-hint">Describe the whole class only. No student names.</p>
          </div>
        </div>
        {status}
        {alert}
        <div className="pathway-actions">
          <Button
            type="button"
            disabled={busy || !text.trim()}
            onClick={() => {
              setError("");
              setStep("check");
            }}
          >
            Next: check what Scaffold read
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            Fill it in myself instead
          </Button>
        </div>
      </section>
    );

  if (step === "check")
    return (
      <section className="pathway-section" aria-labelledby="draft-heading">
        <p className="pathway-step">Step 2 of 3</p>
        <h2 id="draft-heading" ref={heading} tabIndex={-1}>
          <FileText size={21} aria-hidden="true" /> Check what Scaffold read
        </h2>
        <p>
          Fix anything that was misread, and cut parts that aren't about this
          unit. Only this text is sent to Scaffold's AI, once, and it isn't saved.
        </p>
        <div className="pathway-field">
          <label htmlFor={ids.text}>Your curriculum text</label>
          <textarea
            id={ids.text}
            className="pathway-curriculum"
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
          />
          <Counter value={text.length} max={CURRICULUM_TEXT_MAX} over={tooLong} />
        </div>
        {tooLong && (
          <p role="alert" className="pathway-error">
            This is longer than Scaffold can read at once (about 24,000 characters). Keep the parts about this unit.
          </p>
        )}
        <PersonalDetailsReview
          fields={[
            { id: "text", label: "Curriculum text", value: text },
            { id: "profile", label: "Your class's language", value: setup.classProfile, personPhrasing: true },
          ]}
          onChange={(id, value) =>
            id === "text" ? setText(value) : setSetup({ ...setup, classProfile: value })
          }
        />
        <p className="pathway-hint">
          Please leave out student names and personal details. The check above
          runs only in your browser; it is an aid, not a guarantee.
        </p>
        {signInPanel}
        {status}
        {alert}
        <div className="pathway-actions">
          <Button type="button" disabled={busy || !account || tooLong || !text.trim()} onClick={() => void ask()}>
            {busy ? "Reading…" : "Next: Scaffold's questions"}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep("add")}>
            Back
          </Button>
        </div>
      </section>
    );

  return (
    <section className="pathway-section" aria-labelledby="draft-heading">
      <p className="pathway-step">Step 3 of 3</p>
      <h2 id="draft-heading" ref={heading} tabIndex={-1}>
        <MessageCircleQuestion size={21} aria-hidden="true" /> A few questions for you
      </h2>
      {questions?.reading && (
        <div className="pathway-reading">
          <p>
            <strong>Here's what I understood:</strong> {questions.reading}
          </p>
          <p className="pathway-hint">Not right? Go back and fix the text.</p>
        </div>
      )}
      <p>
        Your answers decide how the pathway is built. Choose one, or write your
        own. You can skip a question and Scaffold will suggest something.
      </p>
      {questions?.questions.map((q, n) => (
        <fieldset className="pathway-question" key={q.id} disabled={busy}>
          <legend>
            {n + 1}. {q.question}
          </legend>
          {q.fromCurriculum && (
            <p className="pathway-quote">
              <Quote size={15} aria-hidden="true" />
              <span>
                <span className="sr-only">From your curriculum: </span>“{q.fromCurriculum}”
              </span>
            </p>
          )}
          <p className="pathway-hint">Why it matters: {q.why}</p>
          {[...q.options.map((o) => o.label), OWN].map((label) => (
            <label className="pathway-choice" key={label}>
              <input
                type="radio"
                name={q.id}
                checked={choices[q.id] === label}
                onChange={() => setChoices({ ...choices, [q.id]: label })}
              />
              {label === OWN ? "My own answer" : label}
            </label>
          ))}
          {choices[q.id] === OWN && (
            <textarea
              aria-label={`Your answer to question ${n + 1}`}
              maxLength={400}
              value={own[q.id] ?? ""}
              onChange={(e) => setOwn({ ...own, [q.id]: e.target.value })}
            />
          )}
        </fieldset>
      ))}
      {status}
      {alert}
      <div className="pathway-actions">
        <Button type="button" disabled={busy} onClick={() => void draft()}>
          {busy ? "Drafting…" : "Draft my pathway"}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep("check")}>
          Back to the text
        </Button>
      </div>
      <p className="pathway-hint">
        Reading and drafting each use one of today's generations. Nothing is
        saved until you save the pathway.
      </p>
    </section>
  );
}

export function Counter({ value, max, over }: { value: number; max: number; over?: boolean }) {
  return (
    <p className={over || value > max ? "pathway-counter pathway-counter-over" : "pathway-counter"} aria-live="polite">
      {value.toLocaleString()} / {max.toLocaleString()} characters
      {value > max && ` · ${(value - max).toLocaleString()} over: shorten it to save`}
    </p>
  );
}
