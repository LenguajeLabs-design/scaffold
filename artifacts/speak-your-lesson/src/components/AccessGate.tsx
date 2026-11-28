/**
 * Full-screen account gate.
 * Shown when the user hasn't started a live session yet.
 * Validates a verified Google account against the API and optionally checks
 * a private-beta access code; on success, calls onUnlock(code).
 * "Explore a sample plan" skips to local sample data without hitting the API.
 */

import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Languages,
  Loader2,
  MessageSquareQuote,
  Route,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveApiUrl } from "@/lib/api-base-url";
import { trackFunnelEvent } from "@/lib/analytics";

import { setCredential } from "@/lib/auth-session";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select: boolean;
          }): void;
          renderButton(
            element: HTMLElement,
            options: {
              theme: string;
              size: string;
              text?: string;
              width?: string;
            },
          ): void;
        };
      };
    };
  }
}

function ScaffoldMark() {
  return (
    <span className="scaffold-mark" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

interface AccessGateProps {
  onUnlock: (code: string, admin?: boolean) => void;
  onDemo: () => void;
  adminOnly?: boolean;
}

export function AccessGate({
  onUnlock,
  onDemo,
  adminOnly = false,
}: AccessGateProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [showAccessForm, setShowAccessForm] = useState(adminOnly);

  const [credential, setGoogleCredential] = useState<string | null>(null);
  const [dailyLimit, setDailyLimit] = useState<number | null>(null);
  const [requireAccessCode, setRequireAccessCode] = useState(false);
  const googleButton = useRef<HTMLDivElement>(null);
  const accessCodeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let cancelled = false;
    let script: HTMLScriptElement | undefined;
    async function initialize() {
      try {
        const response = await fetch(resolveApiUrl("/api/access/config"), {
      credentials: "include",
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) throw new Error();
        const config = await response.json();
        if (!config.googleClientId) throw new Error();
        if (cancelled) return;
        setDailyLimit(config.accountDailyLimit ?? config.dailyLimit);
        setRequireAccessCode(Boolean(config.requireAccessCode));
        const render = () => {
          if (
            cancelled ||
            (!showAccessForm && !adminOnly) ||
            !googleButton.current
          )
            return;
          window.google?.accounts.id.initialize({
            client_id: config.googleClientId,
            auto_select: false,
            callback: ({ credential }) => {
              setGoogleCredential(credential);
              setError(null);
            },
          });
          window.google?.accounts.id.renderButton(googleButton.current, {
            theme: "outline",
            size: "large",
          });
        };
        if (window.google) render();
        else {
          script = document.createElement("script");
          script.src = "https://accounts.google.com/gsi/client";
          script.async = true;
          script.onload = render;
          script.onerror = () => {
            if (!cancelled)
              setError(
                "Google sign-in could not load. Please check your connection or try a sample lesson.",
              );
          };
          document.head.appendChild(script);
        }
      } catch {
        if (!cancelled)
          setError(
            "Sign-in is temporarily unavailable. You can still try a sample lesson.",
          );
      }
    }
    void initialize();
    return () => {
      cancelled = true;
      script?.remove();
    };
  }, [adminOnly, showAccessForm]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    setChecking(true);
    setError(null);

    try {
      const res = await fetch(resolveApiUrl("/api/access/validate"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
        },
        body: JSON.stringify(requireAccessCode ? { accessCode: trimmed } : {}),
        signal: AbortSignal.timeout(90_000),
      });

      if (res.status === 401) {
        const details = await res.json();
        setError(
          details.error ??
            (requireAccessCode
              ? "Please sign in again and check your beta code."
              : "Please sign in again."),
        );
        return;
      }

      if (res.status === 429) {
        setError(
          "Too many sign-in attempts. Please wait a few minutes and try again.",
        );
        return;
      }
      if (!res.ok) {
        setError(
          "The planning service is unavailable. Please try again shortly.",
        );
        return;
      }
      const result: unknown = await res.json();
      if (
        !result ||
        typeof result !== "object" ||
        !("valid" in result) ||
        result.valid !== true
      ) {
        setError(
          "The planning service returned an unexpected response. Please try again.",
        );
        return;
      }
      if (credential) setCredential(credential);
      onUnlock(
        trimmed || (adminOnly ? "admin" : ""),
        "admin" in result && result.admin === true,
      );
    } catch {
      setError("Couldn't reach the server. Please check your connection.");
    } finally {
      setChecking(false);
    }
  }

  function revealAccessForm() {
    trackFunnelEvent("landing_cta_clicked", "landing");
    setShowAccessForm(true);
    if (adminOnly || requireAccessCode) {
      window.setTimeout(() => accessCodeInput.current?.focus(), 80);
    }
  }

  const previewRows = [
    {
      icon: BookOpenCheck,
      title: "Learning goal",
      badge: "bg-[#7C8CFF]/18 text-[#5062E8]",
    },
    {
      icon: Languages,
      title: "Language objective",
      badge: "bg-[#7ED957]/20 text-[#2F8F3D]",
    },
    {
      icon: MessageSquareQuote,
      title: "Sentence frames",
      badge: "bg-[#FFD166]/28 text-[#A46E00]",
    },
    {
      icon: Route,
      title: "Teacher moves",
      badge: "bg-[#7C8CFF]/18 text-[#5062E8]",
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-[96rem] items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-2.5 text-primary">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-[0_8px_20px_rgba(15,45,74,0.10)] ring-1 ring-[var(--brand-blue)]/15">
            <ScaffoldMark />
          </span>
          <span className="text-2xl font-semibold tracking-tight text-[var(--brand-indigo)]">
            Scaffold
          </span>
        </div>

        <div className="hidden items-center gap-6 text-sm font-medium text-[var(--brand-indigo)]/80 md:flex">
          <span>Lesson Planner</span>
          <span>Classroom Copilot</span>
          <button
            type="button"
            onClick={revealAccessForm}
            className="transition-colors hover:text-[var(--brand-indigo)]"
          >
            Sign in
          </button>
          {!adminOnly && (
            <button
              type="button"
              onClick={onDemo}
              className="transition-colors hover:text-[var(--brand-indigo)]"
            >
              Sample plan
            </button>
          )}
          <Button
            type="button"
            onClick={revealAccessForm}
            className="h-11 px-5 text-sm font-semibold shadow-[0_12px_28px_rgba(15,45,74,0.16)]"
          >
            Start planning
          </Button>
        </div>
      </header>

      <main className="mx-auto grid min-h-[calc(100vh-5.25rem)] w-full max-w-[96rem] items-center gap-8 px-5 pb-10 pt-3 sm:px-8 lg:grid-cols-[minmax(0,0.96fr)_minmax(34rem,1.04fr)] lg:items-stretch lg:gap-12 lg:px-12 lg:pb-0">
        <section className="space-y-8 lg:flex lg:flex-col lg:justify-center lg:py-12">
          <div className="space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--brand-teal-strong)]">
              Practical support for multilingual learners
            </p>
            <div className="space-y-4">
              <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-0.055em] text-[var(--brand-indigo)] sm:text-5xl lg:text-[4.9rem] xl:text-[5.45rem]">
                Same lesson.
                <br />
                More learners.
                <br />
                <span className="relative inline-block text-[#7C8CFF]">
                  Brighter possibilities.
                  <span
                    className="absolute -bottom-2 left-1 h-2 w-[92%] rounded-full bg-[#FFD166]/80"
                    aria-hidden="true"
                  />
                </span>
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg lg:text-xl">
                {adminOnly
                  ? "Sign in with your allowlisted Google account to test Scaffold."
                  : "Turn rough lesson notes into practical language supports teachers can review, adapt, and trust."}
              </p>
            </div>
          </div>

          {!showAccessForm && !adminOnly && (
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button
                type="button"
                onClick={onDemo}
                className="h-14 gap-2 px-7 text-base font-semibold shadow-[0_14px_30px_rgba(15,45,74,0.18)] sm:w-auto"
                data-testid="button-demo"
              >
                Explore sample plan
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={revealAccessForm}
                className="h-14 border-border/80 bg-white px-7 text-base font-semibold text-[var(--brand-indigo)] shadow-sm hover:bg-white"
              >
                Start with your lesson
              </Button>
            </div>
          )}

          {!showAccessForm && !adminOnly && (
            <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
              See a prepared example without signing in, or start the live
              planner with your verified account.
            </p>
          )}

          {!adminOnly && (
            <div className="grid max-w-xl gap-4 text-sm leading-relaxed text-muted-foreground sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              <p className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#7ED957]/18 text-[var(--brand-teal-strong)]">
                  <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>Teacher judgment stays central</span>
              </p>
              <span
                className="hidden h-10 w-px bg-border sm:block"
                aria-hidden="true"
              />
              <p className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#7C8CFF]/14 text-[#5062E8]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>Student privacy first</span>
              </p>
            </div>
          )}

          {showAccessForm && (
            <div className="max-w-xl rounded-[1.35rem] border border-white/85 bg-white/90 p-4 shadow-[0_22px_70px_rgba(15,45,74,0.12)] backdrop-blur-xl sm:p-5">
              {!adminOnly && !requireAccessCode && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-foreground">
                    Start with your verified Google account
                  </p>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    No access code needed. Sign in so Scaffold can protect the
                    service and apply fair daily limits while you plan.
                  </p>
                </div>
              )}

              {(adminOnly || requireAccessCode) && (
                <form
                  onSubmit={handleSubmit}
                  className="grid gap-3 sm:grid-cols-[1fr_auto]"
                >
                  <div className="space-y-2">
                    <label
                      htmlFor="access-code"
                      className="text-sm font-medium text-foreground"
                    >
                      {adminOnly ? "Admin access" : "Beta access code"}
                    </label>
                    <Input
                      ref={accessCodeInput}
                      id="access-code"
                      type="text"
                      placeholder={adminOnly ? "No code needed" : "e.g. SUZHOU"}
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        if (error) setError(null);
                      }}
                      autoFocus
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      className="h-12 text-sm tracking-wider uppercase placeholder:uppercase placeholder:tracking-normal"
                      data-testid="input-access-code"
                      disabled={checking}
                    />
                  </div>

                  <div className="flex items-end">
                    <Button
                      type="submit"
                      className="h-12 w-full px-6 text-sm font-semibold shadow-[0_12px_28px_rgba(15,45,74,0.18)] sm:w-auto"
                      disabled={
                        checking ||
                        !credential ||
                        (!adminOnly && requireAccessCode && !code.trim())
                      }
                      data-testid="button-unlock"
                    >
                      {checking ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Connecting...
                        </>
                      ) : adminOnly ? (
                        "Enter Admin Mode"
                      ) : (
                        "Start planning"
                      )}
                    </Button>
                  </div>
                </form>
              )}

              {error && (
                <p
                  className="mt-3 text-sm font-medium text-destructive"
                  role="alert"
                >
                  {error}
                </p>
              )}

              {!adminOnly && (
                <div className="mt-4 space-y-2 border-t border-border/60 pt-4">
                  <p className="text-xs font-medium text-foreground">
                    {requireAccessCode
                      ? "Verified email required for private beta use"
                      : "Verified email required for live use"}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Sign in with Google so we can keep your usage tied to your
                    account. Your email is used for account access, not placed
                    in lesson prompts or student records.
                  </p>
                  <div
                    ref={googleButton}
                    aria-label="Sign in with Google to start planning"
                  />
                  {credential && (
                    <p className="text-xs text-[var(--brand-teal-strong)]">
                      Verified account connected.
                    </p>
                  )}
                  {!requireAccessCode && (
                    <form onSubmit={handleSubmit} className="pt-1">
                      <Button
                        type="submit"
                        className="h-12 w-full px-6 text-sm font-semibold shadow-[0_12px_28px_rgba(15,45,74,0.18)] sm:w-auto"
                        disabled={checking || !credential}
                        data-testid="button-unlock"
                      >
                        {checking ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Connecting...
                          </>
                        ) : (
                          "Start planning"
                        )}
                      </Button>
                    </form>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs leading-relaxed text-muted-foreground">
                  {!adminOnly && dailyLimit !== null && (
                    <p>
                      {dailyLimit} guided generations per day across both tools.
                      Demo access remains available without sign-in.
                    </p>
                  )}
                  {adminOnly && (
                    <p>
                      Admin mode bypasses the public daily limit; emergency
                      safety ceilings still apply.
                    </p>
                  )}
                  {!adminOnly && requireAccessCode && (
                    <p>
                      Need a code?{" "}
                      <a
                        href="mailto:forozc1@gmail.com"
                        className="font-medium text-primary hover:underline"
                      >
                        Email forozc1@gmail.com
                      </a>
                    </p>
                  )}
                </div>
                {!adminOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onDemo}
                    className="min-h-11 shrink-0 border-[var(--brand-teal)]/30 bg-[var(--brand-teal)]/[0.07] text-[var(--brand-teal-strong)] hover:border-[var(--brand-teal)]/45 hover:bg-[var(--brand-teal)]/[0.12] md:hidden"
                    data-testid="button-demo"
                  >
                    <FlaskConical className="h-4 w-4" aria-hidden="true" />
                    Explore a sample plan
                  </Button>
                )}
              </div>

              {adminOnly ? (
                <div className="mt-4 space-y-2 border-t border-border/60 pt-4">
                  <p className="text-xs text-muted-foreground">
                    Google admin sign-in
                  </p>
                  <div
                    ref={googleButton}
                    aria-label="Sign in with Google for admin testing"
                  />
                  {credential && (
                    <p className="text-xs text-muted-foreground">
                      Admin sign-in ready.
                    </p>
                  )}
                </div>
              ) : (
                <a
                  href="/admin"
                  className="mt-4 block text-xs text-muted-foreground hover:text-primary hover:underline"
                >
                  Admin testing link
                </a>
              )}
            </div>
          )}
        </section>

        <section className="scaffold-geometric-accent relative hidden min-h-[40rem] rounded-tl-[2rem] shadow-[0_28px_90px_rgba(15,45,74,0.22)] lg:block">
          <div className="scaffold-geometric-grid" aria-hidden="true" />
          <div className="scaffold-geometric-spark" aria-hidden="true" />

          <div className="relative flex h-full min-h-[40rem] items-center justify-center p-12 xl:p-16">
            <div className="w-full max-w-xl rounded-[1.35rem] bg-white/95 p-9 shadow-[0_24px_60px_rgba(7,16,35,0.24)] backdrop-blur-sm xl:p-12">
              <p className="text-2xl font-semibold tracking-tight text-foreground">
                Scaffold prepares
              </p>

              <div className="mt-7 divide-y divide-border/70">
                {previewRows.map(({ icon: Icon, title, badge }) => (
                  <div key={title} className="flex items-center gap-5 py-4">
                    <span
                      className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl ${badge}`}
                    >
                      <Icon className="h-7 w-7" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-xl font-medium text-[var(--brand-indigo)]">
                      {title}
                    </span>
                    <span
                      className="flex h-8 w-14 shrink-0 items-center rounded-full bg-[var(--brand-teal)] px-1 shadow-inner"
                      aria-hidden="true"
                    >
                      <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-full bg-white text-[var(--brand-teal-strong)] shadow-sm">
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
