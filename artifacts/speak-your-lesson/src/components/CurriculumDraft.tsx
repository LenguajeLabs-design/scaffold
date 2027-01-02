import { useEffect, useId, useRef, useState } from "react";
import { Camera, FileText, MessageCircleQuestion, Quote } from "lucide-react";
import {
  askPathwayQuestions,
  draftPathway,
  getPathwayAllowance,
  ApiError,
  type PathwayAllowance,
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
  validateCurriculumFiles,
  READER_LIMITS,
} from "@/lib/curriculum-reader";
import { useUnfinishedPathway } from "@/hooks/use-unfinished-pathway";

const OWN = "__own__";
const grades = [...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)];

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
  const [warnings, setWarnings] = useState<string[]>([]);
  const [allowance, setAllowance] = useState<PathwayAllowance | null>(null);
  const [allowanceError, setAllowanceError] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [retryBlocked, setRetryBlocked] = useState(false);
  const confirmLeave = useUnfinishedPathway(
    Boolean(text || setup.title || setup.classProfile || questions || busy),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  const askedSetup = useRef("");
  const fileBudget = useRef({ count: 0, bytes: 0 });
  const ids = {
    text: useId(),
    profile: useId(),
    title: useId(),
    grade: useId(),
    weeks: useId(),
  };
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    requestAnimationFrame(() => heading.current?.focus());
  }, [step]);
  async function refreshAllowance() {
    if (!account) return;
    try {
      setAllowance(
        await getPathwayAllowance({
          accessCode: getStoredAccessCode() || undefined,
        }),
      );
      setAllowanceError("");
    } catch {
      setAllowanceError(
        "Your allowance could not be checked. Try Refresh allowance.",
      );
    }
  }
  useEffect(() => {
    if (account) void refreshAllowance();
    else setAllowance(null);
  }, [account?.id]);
  useEffect(() => {
    if (!allowance?.cooldownSeconds) return;
    const timer = window.setTimeout(
      () =>
        setAllowance(
          (value) =>
            value && {
              ...value,
              cooldownSeconds: Math.max(0, value.cooldownSeconds - 1),
            },
        ),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [allowance?.cooldownSeconds]);

  async function addFiles(files: FileList | null, asPhotos = false) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    const request = new AbortController();
    controller.current = request;
    const timer = window.setTimeout(() => request.abort(), 120_000);
    const readOptions = {
      signal: request.signal,
      onWarning: (warning: string) =>
        setWarnings((current) =>
          current.includes(warning) ? current : [...current, warning],
        ),
    };
    const parts: string[] = [];
    try {
      const list = Array.from(files);
      validateCurriculumFiles(list);
      const bytes = list.reduce((total, file) => total + file.size, 0);
      if (
        fileBudget.current.count + list.length > READER_LIMITS.files ||
        fileBudget.current.bytes + bytes > READER_LIMITS.totalBytes
      )
        throw new CurriculumReadError(
          "This unfinished unit is limited to 10 files and 40 MB total. Clear its text to start reading a different unit.",
        );
      if (asPhotos) parts.push(await readPhotos(list, setReading, readOptions));
      else
        for (const [i, file] of list.entries())
          parts.push(
            `[Document ${fileBudget.current.count + i + 1}]\n${await readCurriculumFile(file, setReading, readOptions)}`,
          );
      const added = parts.filter(Boolean).join("\n\n");
      if (!added)
        throw new CurriculumReadError(
          "Scaffold couldn't find any text there. Try another file, a clearer photo, or paste the text.",
        );
      setText((current) =>
        current.trim() ? `${current.trim()}\n\n${added}` : added,
      );
      fileBudget.current = {
        count: fileBudget.current.count + list.length,
        bytes: fileBudget.current.bytes + bytes,
      };
    } catch (caught) {
      setError(
        request.signal.aborted
          ? "Reading stopped. No file or extracted text was sent. Try a smaller unit or paste its text."
          : caught instanceof CurriculumReadError
            ? caught.message
            : "That file couldn't be read here. Try another file, or paste the text.",
      );
    } finally {
      window.clearTimeout(timer);
      setReading("");
      setBusy(false);
    }
  }

  function editText(value: string) {
    setText(value);
    if (!value) {
      fileBudget.current = { count: 0, bytes: 0 };
      setWarnings([]);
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
    const current = JSON.stringify({ ...body(), accessCode: undefined });
    if (questions && askedSetup.current === current) {
      setStep("questions");
      return;
    }
    setBusy(true);
    setError("");
    const request = new AbortController();
    controller.current = request;
    try {
      const result = await askPathwayQuestions(body(), {
        signal: request.signal,
      });
      setQuestions(result);
      askedSetup.current = current;
      setChoices({});
      setOwn({});
      setAttempts(0);
      setRetryBlocked(false);
      setStep("questions");
      void refreshAllowance();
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
        answer: (choices[q.id] === OWN
          ? (own[q.id] ?? "")
          : (choices[q.id] ?? "")
        )
          .trim()
          .slice(0, 400),
      }))
      .filter((a) => a.answer);
    try {
      setAttempts((value) => value + 1);
      onDraft(
        await draftPathway(
          { ...body(), answers, draftSession: questions.draftSession },
          { signal: request.signal },
        ),
      );
    } catch (caught) {
      if (!request.signal.aborted) {
        const code =
          caught instanceof ApiError &&
          typeof caught.data === "object" &&
          caught.data !== null &&
          "code" in caught.data
            ? String(caught.data.code)
            : "";
        if (
          [
            "cooldown",
            "capacity",
            "daily_limit",
            "in_flight",
            "duplicate",
            "off_topic",
            "invalid_session",
          ].includes(code)
        )
          setAttempts((value) => Math.max(0, value - 1));
        if (["retry_limit", "invalid_session", "duplicate"].includes(code))
          setRetryBlocked(true);
        setError(
          `${generationErrorMessage(caught)} Your answers are still here. You can try the draft again when available. Reloading or leaving clears them; the questions will not be requested again by Retry.`,
        );
        void refreshAllowance();
        setBusy(false);
      }
    }
  }

  const tooLong = curriculumTooLong(text);
  const wait = (allowance?.cooldownSeconds ?? 0) > 0;
  const reuseQuestions = Boolean(
    questions &&
    askedSetup.current === JSON.stringify({ ...body(), accessCode: undefined }),
  );
  const canAsk = Boolean(
    allowance?.enabled &&
    (reuseQuestions ||
      ((allowance.remaining === null || allowance.remaining >= 2) && !wait)),
  );
  const canDraft = Boolean(
    allowance?.enabled &&
    (allowance.remaining === null || allowance.remaining >= 1) &&
    !wait &&
    !retryBlocked &&
    attempts < (questions?.maxDraftAttempts ?? 3),
  );
  const allowancePanel = account && (
    <div className="pathway-hint" role="status">
      <p>
        {allowance
          ? allowance.remaining === null
            ? "Your account can draft. Service cost limits still apply."
            : `${allowance.remaining} successful generations left today, shared with lesson planning. Resets at midnight UTC.`
          : "Checking your allowance…"}
      </p>
      {allowance && !allowance.enabled && (
        <p>AI drafting is paused. You can use the manual editor.</p>
      )}
      {wait && (
        <p>
          Please wait {allowance?.cooldownSeconds} seconds before the next AI
          step.
        </p>
      )}
      {allowanceError && <p>{allowanceError}</p>}
      <Button
        type="button"
        variant="ghost"
        disabled={busy}
        onClick={() => void refreshAllowance()}
      >
        Refresh allowance
      </Button>
    </div>
  );
  const extractionWarnings = warnings.length > 0 && (
    <div role="alert" className="pathway-hint">
      <strong>Check the extraction before continuing</strong>
      <ul>
        {warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </div>
  );
  const signInPanel = !account && (
    <div className="pathway-signin">
      <p>
        Sign in with Google so Scaffold can read your curriculum. It uses your
        daily drafting allowance.
      </p>
      <GoogleSignInButton
        onCredential={(credential) =>
          void signIn(credential).catch((caught) =>
            setError(
              caught instanceof Error
                ? caught.message
                : "Sign-in didn't finish. Try again.",
            ),
          )
        }
      />
    </div>
  );
  const status = (busy || reading) && (
    <p role="status" className="pathway-status">
      {reading ||
        (step === "questions"
          ? "Drafting your pathway from your answers… This can take a minute."
          : "Reading your curriculum and choosing questions…")}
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
        <p className="pathway-hint">
          Questions and drafting use two successful generations from the same
          allowance as lesson plans. Failed attempts do not use personal
          allowance. Draft attempts are limited to three per session. Source
          text and answers stay on this page until sent; leaving clears them.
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
            onChange={(e) => editText(e.target.value)}
            placeholder="Unit overview, standards, learning goals, final task…"
          />
          <Counter
            value={text.length}
            max={CURRICULUM_TEXT_MAX}
            over={tooLong}
          />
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
                onChange={(e) =>
                  setSetup({ ...setup, gradeLevel: e.target.value })
                }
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
                  setSetup({
                    ...setup,
                    weeks: Math.min(
                      8,
                      Math.max(1, Number(e.target.value) || 1),
                    ),
                  })
                }
              />
            </div>
          </div>
          <div className="pathway-field pathway-wide">
            <label htmlFor={ids.profile}>
              Your class's language (optional)
            </label>
            <textarea
              id={ids.profile}
              maxLength={600}
              value={setup.classProfile}
              placeholder="For example: most students are new to English and speak Arabic or Mandarin; a few read and write confidently."
              onChange={(e) =>
                setSetup({ ...setup, classProfile: e.target.value })
              }
            />
            <p className="pathway-hint">
              Describe the whole class only. No student names.
            </p>
          </div>
        </div>
        {status}
        {reading && (
          <Button
            type="button"
            variant="outline"
            onClick={() => controller.current?.abort()}
          >
            Cancel reading
          </Button>
        )}
        {extractionWarnings}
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
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (confirmLeave()) onCancel();
            }}
          >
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
          unit. The reviewed text is sent to OpenAI twice: for questions and for
          the draft. Scaffold does not save the source text or your answers.
        </p>
        <div className="pathway-field">
          <label htmlFor={ids.text}>Your curriculum text</label>
          <textarea
            id={ids.text}
            className="pathway-curriculum"
            value={text}
            disabled={busy}
            onChange={(e) => editText(e.target.value)}
          />
          <Counter
            value={text.length}
            max={CURRICULUM_TEXT_MAX}
            over={tooLong}
          />
        </div>
        {tooLong && (
          <p role="alert" className="pathway-error">
            This is longer than Scaffold can read at once (about 24,000
            characters). Keep the parts about this unit.
          </p>
        )}
        <PersonalDetailsReview
          fields={[
            { id: "title", label: "Unit title", value: setup.title },
            { id: "text", label: "Curriculum text", value: text },
            {
              id: "profile",
              label: "Your class's language",
              value: setup.classProfile,
              personPhrasing: true,
            },
          ]}
          onChange={(id, value) =>
            id === "text"
              ? setText(value)
              : setSetup({
                  ...setup,
                  [id === "title" ? "title" : "classProfile"]: value,
                })
          }
        />
        <p className="pathway-hint">
          Please leave out student names and personal details. The check above
          runs only in your browser; it is an aid, not a guarantee.
        </p>
        {signInPanel}
        {allowancePanel}
        {extractionWarnings}
        {status}
        {alert}
        <div className="pathway-actions">
          <Button
            type="button"
            disabled={busy || !account || !canAsk || tooLong || !text.trim()}
            onClick={() => void ask()}
          >
            {busy ? "Reading…" : "Next: Scaffold's questions"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => setStep("add")}
          >
            Back
          </Button>
        </div>
      </section>
    );

  return (
    <section className="pathway-section" aria-labelledby="draft-heading">
      <p className="pathway-step">Step 3 of 3</p>
      <h2 id="draft-heading" ref={heading} tabIndex={-1}>
        <MessageCircleQuestion size={21} aria-hidden="true" /> A few questions
        for you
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
                <span className="sr-only">From your curriculum: </span>“
                {q.fromCurriculum}”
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
      <PersonalDetailsReview
        fields={(questions?.questions ?? []).flatMap((q, n) =>
          choices[q.id] === OWN
            ? [
                {
                  id: q.id,
                  label: `Answer to question ${n + 1}`,
                  value: own[q.id] ?? "",
                  personPhrasing: true,
                },
              ]
            : [],
        )}
        onChange={(id, value) =>
          setOwn((current) => ({ ...current, [id]: value }))
        }
      />
      <p className="pathway-hint">
        Review your own answers for names and private details. Suggestions are
        an aid, not a guarantee. These answers are never saved or logged by
        Scaffold.
      </p>
      {allowancePanel}
      {status}
      {alert}
      <div className="pathway-actions">
        <Button
          type="button"
          disabled={busy || !canDraft}
          onClick={() => void draft()}
        >
          {busy
            ? "Drafting…"
            : attempts > 0
              ? "Try drafting again"
              : "Draft my pathway"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => setStep("check")}
        >
          Back to the text
        </Button>
      </div>
      <p className="pathway-hint">
        Reading and drafting each use one of today's generations. Nothing is
        saved until you save the pathway.
      </p>
      {attempts >= (questions?.maxDraftAttempts ?? 3) && (
        <p role="alert">
          This session has reached its draft-attempt limit. Your answers are
          still here. You can return to the manual editor; leaving or reloading
          clears this session.
        </p>
      )}
    </section>
  );
}

export function Counter({
  value,
  max,
  over,
}: {
  value: number;
  max: number;
  over?: boolean;
}) {
  return (
    <p
      className={
        over || value > max
          ? "pathway-counter pathway-counter-over"
          : "pathway-counter"
      }
      aria-live="polite"
    >
      {value.toLocaleString()} / {max.toLocaleString()} characters
      {value > max &&
        ` · ${(value - max).toLocaleString()} over: shorten it to save`}
    </p>
  );
}
