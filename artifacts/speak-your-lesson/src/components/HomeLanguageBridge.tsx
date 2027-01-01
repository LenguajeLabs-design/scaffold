import { useEffect, useRef, useState } from "react";
import { Globe2 } from "lucide-react";
import {
  generateHomeLanguageBridge,
  type GenerateHomeLanguageBridgeBody,
  type HomeLanguageBridge as Bridge,
  type LessonPlan,
} from "@workspace/api-client-react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  BRIDGE_LABEL,
  LANGUAGE_CHOICES,
  languageAttributes,
  readHomeLanguageBridge,
  readLanguageChoices,
  rememberLanguageChoices,
} from "@/lib/home-language-bridge";
import { getStoredAccessCode } from "@/hooks/use-access-code";
import { generationErrorMessage } from "@/lib/generation-error";
import "./home-language-bridge.css";

class UncheckedTranslationError extends Error {}

export function BridgeContent({ bridge }: { bridge: Bridge }) {
  return (
    <>
      <h2>
        <Globe2 aria-hidden="true" /> Home-language bridge
      </h2>
      <p className="home-bridge-label">{BRIDGE_LABEL}</p>
      {bridge.languages.map((item) => (
        <section key={item.language} className="home-bridge-language">
          <h3>Students who speak {item.language}</h3>
          {item.uncertainty ? (
            <p>{item.uncertainty}</p>
          ) : (
            <>
              <table>
                <caption>Key words in English and {item.language}</caption>
                <thead>
                  <tr>
                    <th scope="col">English</th>
                    <th scope="col">{item.language}</th>
                  </tr>
                </thead>
                <tbody>
                  {item.vocabulary.map((word, i) => (
                    <tr key={i}>
                      <td>{word.english}</td>
                      <td
                        className="home-bridge-translation"
                        {...languageAttributes(item.language, word.translation)}
                      >
                        {word.translation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="home-bridge-why">Why: {item.vocabularyWhy}</p>
              <h4>Big idea preview</h4>
              <p
                className="home-bridge-translation"
                {...languageAttributes(item.language, item.preview.join(" "))}
              >
                {item.preview.join(" ")}
              </p>
              <p className="home-bridge-why">Why: {item.previewWhy}</p>
              {item.cognateTip && (
                <>
                  <h4>A word connection</h4>
                  <p>{item.cognateTip}</p>
                  <p className="home-bridge-why">Why: {item.cognateWhy}</p>
                </>
              )}
            </>
          )}
        </section>
      ))}
      <h3>Try this with partners</h3>
      <p>{bridge.teacherMove}</p>
      <p className="home-bridge-why">Why: {bridge.teacherMoveWhy}</p>
      <h3>When to reduce this support</h3>
      <p>{bridge.reduceWhen}</p>
    </>
  );
}

export function HomeLanguageBridge({
  lesson,
  gradeLevel,
  supportLevel,
  readOnly,
  onAdd,
}: {
  lesson: LessonPlan;
  gradeLevel: string;
  supportLevel: string;
  readOnly?: boolean;
  onAdd: (bridge: Bridge) => void | Promise<void>;
}) {
  const bridge = readHomeLanguageBridge(lesson.homeLanguageBridge);
  const alreadySpanish = lesson.studentMaterialsLanguage === "es";
  const isAvailable = (language: string) =>
    !alreadySpanish || language.trim().toLowerCase() !== "spanish";
  const [open, setOpen] = useState(false);
  const [languages, setLanguages] = useState(() =>
    readLanguageChoices().filter(isAvailable),
  );
  const [other, setOther] = useState("");
  const [showOther, setShowOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const eligible = supportLevel === "1" || supportLevel === "2";
  function toggle(language: string) {
    const next = languages.includes(language)
      ? languages.filter((item) => item !== language)
      : languages.length < 3
        ? [...languages, language]
        : languages;
    setLanguages(next);
    rememberLanguageChoices(next);
  }
  async function generate() {
    setError("");
    setBusy(true);
    const request = new AbortController();
    controller.current = request;
    try {
      const result = await generateHomeLanguageBridge(
        {
          keyVocabulary: lesson.keyVocabulary.filter((word) => word.trim()),
          lessonGoal: lesson.contentObjective || lesson.integratedUnitGoal,
          gradeLevel:
            gradeLevel as GenerateHomeLanguageBridgeBody["gradeLevel"],
          languages,
          accessCode: getStoredAccessCode() || undefined,
        },
        { signal: request.signal },
      );
      const checked = readHomeLanguageBridge(result);
      if (!checked)
        throw new UncheckedTranslationError(
          "The translation could not be checked. Please try again.",
        );
      await onAdd(checked);
      setOpen(false);
      requestAnimationFrame(() =>
        heading.current?.focus({ preventScroll: true }),
      );
    } catch (caught) {
      if (!request.signal.aborted)
        setError(
          caught instanceof UncheckedTranslationError
            ? caught.message
            : generationErrorMessage(caught),
        );
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="home-bridge-area">
      {bridge && (
        <section
          className="home-bridge"
          ref={heading}
          tabIndex={-1}
          aria-label="Home-language bridge"
        >
          <BridgeContent bridge={bridge} />
        </section>
      )}
      {eligible && !readOnly && !bridge && (
        <>
          {alreadySpanish && <p>Student materials are already in Spanish.</p>}
          <Button
            type="button"
            variant="outline"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Globe2 aria-hidden="true" />
            Add home-language support
          </Button>
          {open && (
            <div className="home-bridge-picker">
              <p id="home-language-help">
                Only add languages you know students speak.
              </p>
              <p>
                Choose up to 3 languages. Don’t include student names. Your last
                choice stays on this device. The generated section is saved and
                shared with this plan.
              </p>
              <fieldset disabled={busy} aria-describedby="home-language-help">
                <legend>Languages</legend>
                <div className="home-bridge-toggles">
                  {[
                    ...LANGUAGE_CHOICES.filter(isAvailable),
                    ...languages.filter(
                      (item) => !LANGUAGE_CHOICES.includes(item),
                    ),
                  ].map((language) => (
                    <Button
                      key={language}
                      type="button"
                      variant="outline"
                      aria-pressed={languages.includes(language)}
                      disabled={
                        !languages.includes(language) && languages.length >= 3
                      }
                      onClick={() => toggle(language)}
                    >
                      {languages.includes(language) && (
                        <span aria-hidden="true">✓</span>
                      )}
                      {language}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    aria-expanded={showOther}
                    onClick={() => setShowOther(!showOther)}
                  >
                    + Other
                  </Button>
                </div>
                {showOther && (
                  <div>
                    <label htmlFor="bridge-other">Other language</label>
                    <Input
                      id="bridge-other"
                      value={other}
                      maxLength={40}
                      onChange={(event) => setOther(event.target.value)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        languages.length >= 3 ||
                        !/^[\p{L}\p{M}][\p{L}\p{M} .()'-]{0,39}$/u.test(
                          other.trim(),
                        ) ||
                        !isAvailable(other) ||
                        languages.some(
                          (item) =>
                            item.toLowerCase() === other.trim().toLowerCase(),
                        )
                      }
                      onClick={() => {
                        toggle(other.trim());
                        setOther("");
                        setShowOther(false);
                      }}
                    >
                      Add language
                    </Button>
                  </div>
                )}
              </fieldset>
              <p>
                The English task and sentence frames stay the same. Adding this
                section uses one generation from your allowance.
              </p>
              <Button
                type="button"
                disabled={busy || !languages.length}
                onClick={generate}
              >
                {busy ? "Adding support…" : "Add to this plan"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <p role="status">
                {busy ? "Preparing vocabulary and a short preview…" : ""}
              </p>
              {error && <p role="alert">{error}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function HomeLanguageDeskCards({ bridge }: { bridge: Bridge }) {
  // Long phrases use fewer cards, preserving readable type and every word.
  const halves = bridge.languages.flatMap((item) => {
    const perHalf = item.vocabulary.some(
      (word) => word.english.length > 40 || word.translation.length > 40,
    )
      ? 2
      : 4;
    return Array.from(
      { length: Math.ceil(item.vocabulary.length / perHalf) },
      (_, index) => ({
        language: item.language,
        words: item.vocabulary.slice(
          index * perHalf,
          index * perHalf + perHalf,
        ),
        continuation: index > 0,
      }),
    );
  });
  return (
    <>
      {Array.from({ length: Math.ceil(halves.length / 2) }, (_, sheet) => (
        <section className="home-bridge-desk-page" key={sheet}>
          {halves.slice(sheet * 2, sheet * 2 + 2).map((item, half) => (
            <div className="home-bridge-desk-half" key={half}>
              <h2>
                <Globe2 aria-hidden="true" /> {item.language} · desk cards
                {item.continuation ? " (continued)" : ""}
              </h2>
              <p>{BRIDGE_LABEL}</p>
              <p>Cut along the dotted lines. Keep the English words in view.</p>
              <div className="home-bridge-card-grid">
                {item.words.map((word, i) => (
                  <div className="home-bridge-desk-card" key={i}>
                    <span>{word.english}</span>
                    <span
                      className="home-bridge-translation"
                      {...languageAttributes(item.language, word.translation)}
                    >
                      {word.translation}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
