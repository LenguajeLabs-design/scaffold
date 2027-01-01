import { DeleteAccountDialog } from "@/components/DeleteAccountDialog";
import { LegalNote } from "@/components/LegalNote";
import {
  Switch,
  Route,
  Router as WouterRouter,
  Link,
  useLocation,
} from "wouter";
import { lazy, Suspense, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import ClassroomCopilot from "@/pages/ClassroomCopilot";
import AdminPage from "@/pages/AdminPage";
import Legal from "@/pages/Legal";
import LandingPreview from "@/pages/LandingPreview";
import { AccessGate } from "@/components/AccessGate";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import {
  AccountSessionProvider,
  useAccountSession,
} from "@/components/account-session";
import {
  OnboardingDialog,
  useFirstVisitOnboarding,
} from "@/components/OnboardingDialog";
import { DEMO_CODE, useAccessCode } from "@/hooks/use-access-code";
import { trackFunnelEvent } from "@/lib/analytics";
import { FeedbackSurveyLink } from "@/components/FeedbackInvitation";
import { HelpCircle, KeyRound } from "lucide-react";
import { normalizePagePath, updatePageMetadata } from "@/lib/site-metadata";
import { loadAccessConfig } from "@/lib/google-sign-in";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const queryClient = new QueryClient({
  defaultOptions: { mutations: { retry: false } },
});
const ACCESS_GATE_ENABLED =
  import.meta.env.VITE_ACCESS_GATE_ENABLED !== "false";

const PathwayPreview = (import.meta.env.DEV || import.meta.env.VITE_PATHWAY_PREVIEW === "true")
  ? lazy(() => import("@/pages/PathwayPreview"))
  : null;

const LanguagePreview = import.meta.env.DEV
  ? lazy(() => import("@/pages/LanguagePreview"))
  : null;

const UnitPlanningPreview = import.meta.env.DEV
  ? lazy(() => import("@/pages/UnitPlanningPreview"))
  : null;

function ScaffoldMark({ className }: { className?: string }) {
  return (
    <span className={`scaffold-mark ${className ?? ""}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

function NavBar({
  isDemo,
  isAccountSignedIn,
  onLogout,
  onOpenAccount,
  showAccessControl,
  onOpenOnboarding,
}: {
  isDemo: boolean;
  isAccountSignedIn: boolean;
  onLogout: () => void;
  onOpenAccount: () => void;
  showAccessControl: boolean;
  onOpenOnboarding: () => void;
}) {
  const [location] = useLocation();

  const tabs = [
    { label: "Lesson Planner", shortLabel: "Planner", href: "/planner" },
    {
      label: "Classroom Copilot",
      shortLabel: "Copilot",
      href: "/classroom-copilot",
    },
  ];

  return (
    <nav
      aria-label="Main navigation"
      className="app-nav sticky top-0 z-40 border-b border-white/80 bg-background/85 shadow-[0_1px_0_rgba(15,45,74,0.05)] backdrop-blur-xl print:hidden"
    >
      <div className="max-w-6xl mx-auto px-4 py-2 min-h-[4.5rem] flex flex-wrap items-center gap-2 sm:gap-5">
        <Link
          href="/"
          aria-label="Scaffold"
          className="flex min-h-11 items-center gap-2 shrink-0 text-primary hover:opacity-80 transition-opacity"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-[0_8px_20px_rgba(15,45,74,0.10)] ring-1 ring-[var(--brand-blue)]/15">
            <ScaffoldMark className="w-5" />
          </span>
          <span className="hidden text-sm font-semibold tracking-tight sm:inline">
            Scaffold
          </span>
        </Link>

        <div className="flex min-w-0 flex-wrap items-center gap-1 flex-1">
          {tabs.map((tab) => {
            const isActive =
              tab.href === "/"
                ? location === "/"
                : location.startsWith(tab.href);
            const content = (
              <span
                className={`inline-flex min-h-11 items-center rounded-xl px-2 text-xs font-medium transition-colors cursor-pointer sm:px-3 sm:text-sm ${
                  isActive
                    ? "bg-card text-primary shadow-sm ring-1 ring-border/70"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </span>
            );
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={isActive ? "page" : undefined}
              >
                {content}
              </Link>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenOnboarding}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
          aria-label="First time here? Open the walkthrough"
          data-testid="button-onboarding"
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
          <span className="hidden lg:inline">First time here?</span>
        </button>

        {showAccessControl && (
          <button
            onClick={isDemo || isAccountSignedIn ? onLogout : onOpenAccount}
            className="shrink-0 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={
              isDemo
                ? "Use an access code"
                : isAccountSignedIn
                  ? "Sign out"
                  : "Sign in"
            }
            aria-label={
              isDemo
                ? "Use an access code"
                : isAccountSignedIn
                  ? "Sign out"
                  : "Sign in"
            }
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isDemo
                ? "Use access code"
                : isAccountSignedIn
                  ? "Sign out"
                  : "Sign in"}
            </span>
          </button>
        )}
      </div>
    </nav>
  );
}

function AccountAccessDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { signIn, error } = useAccountSession();
  const [isSigningIn, setIsSigningIn] = useState(false);

  async function handleCredential(credential: string) {
    setIsSigningIn(true);
    try {
      await signIn(credential);
      onOpenChange(false);
    } finally {
      setIsSigningIn(false);
    }
  }

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-md rounded-2xl bg-card"
        aria-label="Sign in to Scaffold"
      >
        <DialogHeader className="text-left">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--brand-blue-strong)]">
            Your Scaffold account
          </p>
          <DialogTitle className="mt-2 text-xl font-semibold text-foreground">
            See your saved lessons anywhere
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Sign in with Google to open lessons you saved on another device.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-6 space-y-3">
          <GoogleSignInButton onCredential={handleCredential} />
          <LegalNote />
          {isSigningIn && (
            <p className="text-xs text-muted-foreground">
              Loading your saved lessons…
            </p>
          )}
          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Footer({ onDeleteAccount }: { onDeleteAccount?: () => void }) {
  const lenguajeLabsSites = [
    {
      name: "My Multilingual Family",
      domain: "mymultilingualfamily.com",
      href: "https://www.mymultilingualfamily.com",
    },
    {
      name: "ReadLinguaFlow",
      domain: "readlinguaflow.com",
      href: "https://www.readlinguaflow.com",
    },
    {
      name: "Federico Orozco",
      domain: "federicoorozco.co",
      href: "https://www.federicoorozco.co",
    },
    {
      name: "Lingua Strategies",
      domain: "lenguajelabs-design.github.io",
      href: "https://lenguajelabs-design.github.io/Lingua-Strategies",
    },
    {
      name: "Language Support Toolkit",
      domain: "languagesupporttoolkit.app",
      href: "https://www.languagesupporttoolkit.app",
    },
  ];

  return (
    <footer className="ll-footer mt-16 print:hidden">
      <div className="ll-footer__main">
        <div className="ll-footer__intro">
          <Link className="ll-footer__brand" href="/">
            <span className="ll-footer__logo">
              <ScaffoldMark className="w-5" />
            </span>
            <span>Scaffold</span>
          </Link>
          <p>
            Thoughtful planning support for educators of multilingual learners.
          </p>
          <Link className="ll-footer__about" href="/about">
            About Scaffold and its methodology
          </Link>
        </div>

        <div className="ll-footer__sites">
          <p className="ll-footer__label" id="lenguajeLabsSites">
            More from Lenguaje Labs
          </p>
          <nav className="ll-footer__links" aria-labelledby="lenguajeLabsSites">
            {lenguajeLabsSites.map((site) => (
              <a
                href={site.href}
                key={site.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>
                  <strong>{site.name}</strong>
                  <small>{site.domain}</small>
                </span>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M7 17 17 7M8 7h9v9" />
                </svg>
              </a>
            ))}
          </nav>
        </div>
      </div>

      <div className="ll-footer__bottom">
        <span>© 2026 Federico Orozco / Lenguaje Labs</span>
        <nav aria-label="Legal and product information">
          <Link href="/about#about">About</Link>
          <Link href="/about#disclaimer">Disclaimer</Link>
          <Link href="/about#terms">Terms</Link>
          <Link href="/about#privacy">Privacy</Link>
          <FeedbackSurveyLink surface="footer">
            Help us improve Scaffold
          </FeedbackSurveyLink>
          <a href="mailto:hello@federicoorozco.co" className="break-all">
            hello@federicoorozco.co
          </a>
          {onDeleteAccount && (
            <button type="button" onClick={onDeleteAccount}>
              Delete my account
            </button>
          )}
        </nav>
        <span>Version 2.1 · Made for educators, with care.</span>
      </div>
    </footer>
  );
}

function Router() {
  const { accessCode, isAdmin, isDemo, isUnlocked, unlock, enterDemo, exitDemo, logout } =
    useAccessCode();
  const [, navigate] = useLocation();
  const { account } = useAccountSession();
  const [rawLocation] = useLocation();
  const location = normalizePagePath(rawLocation);
  useEffect(() => updatePageMetadata(location), [location]);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const adminOnly = location === "/admin" || location.endsWith("/admin");
  const isInformationalPage = location === "/about";
  // Someone opening the terms or privacy policy gets to read them first.
  const { open: onboardingOpen, setOnboardingOpen } =
    useFirstVisitOnboarding(isInformationalPage);
  const isLanding =
    location === "/" ||
    location === "/landing-preview" ||
    location.endsWith("/landing-preview");
  const [requireAccessCode, setRequireAccessCode] = useState(false);
  const [planningAvailability, setPlanningAvailability] = useState<"checking" | "ready" | "unavailable">(ACCESS_GATE_ENABLED ? "checking" : "unavailable");

  useEffect(() => {
    if (!ACCESS_GATE_ENABLED || adminOnly || isLanding || isInformationalPage)
      return;
    let cancelled = false;
    void loadAccessConfig()
      .then((config) => {
        if (!cancelled) {
          setRequireAccessCode(Boolean(config?.requireAccessCode));
          setPlanningAvailability(config.generationEnabled === false ? "unavailable" : "ready");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRequireAccessCode(false);
          setPlanningAvailability("unavailable");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [adminOnly, isLanding, isInformationalPage]);

  if (isLanding) {
    return (
      <LandingPreview
        onExploreSample={() => {
          trackFunnelEvent("sample_opened", "landing");
          enterDemo();
          setOnboardingOpen(false);
          navigate("/planner");
        }}
        onStartPlanning={() => { exitDemo(); navigate("/planner"); }}
        onStartFromMaterials={() => { exitDemo(); navigate("/planner?start=materials"); }}
      />
    );
  }

  if (adminOnly && isAdmin) {
    return (
      <AdminPage
        onLogout={() => {
          logout();
          navigate("/");
        }}
      />
    );
  }

  if (
    adminOnly ||
    (ACCESS_GATE_ENABLED &&
      requireAccessCode &&
      !isUnlocked &&
      !isInformationalPage)
  ) {
    return (
      <AccessGate
        onUnlock={(code, admin) => {
          unlock(code, admin);
          if (admin) navigate(adminOnly ? "/admin" : "/planner");
        }}
        onDemo={() => {
          trackFunnelEvent("sample_opened", "landing");
          enterDemo();
          setOnboardingOpen(false);
          navigate("/planner");
        }}
        adminOnly={adminOnly}
      />
    );
  }

  const activeAccessCode = accessCode ?? (isDemo ? DEMO_CODE : "public");
  const isSampleMode = isDemo;

  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-background/40">
      <a className="skip-link print:hidden" href="#main-content">
        Skip to content
      </a>
      <div className="scaffold-workspace-accent" aria-hidden="true" />
      <NavBar
        isDemo={isSampleMode}
        isAccountSignedIn={Boolean(account)}
        onLogout={logout}
        onOpenAccount={() => setAccountDialogOpen(true)}
        showAccessControl={ACCESS_GATE_ENABLED}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />
      {isAdmin && (
        <div
          role="status"
          className="mx-auto mt-3 w-full max-w-4xl rounded-xl border border-primary/20 bg-primary/5 px-4 py-2 text-sm print:hidden"
        >
          <strong>Admin Mode</strong> · Unlimited testing access
          <span className="block text-xs text-muted-foreground">
            Emergency usage limits still apply.
          </span>
        </div>
      )}
      <div id="main-content" tabIndex={-1} className="relative z-10 flex-1">
        <Switch>
          <Route path={/^\/(?:planner|shared)\/?$/}>
            <Home accessCode={activeAccessCode} isDemo={isSampleMode} onExitSample={exitDemo} planningAvailability={planningAvailability} />
          </Route>
          <Route path={/^\/classroom-copilot\/?$/}>
            <ClassroomCopilot
              accessCode={activeAccessCode}
              isDemo={isSampleMode}
            />
          </Route>
          {PathwayPreview && <Route path={/^\/pathway-preview\/?$/}>
            <Suspense fallback={<p className="p-8">Loading pathway…</p>}><PathwayPreview /></Suspense>
          </Route>}
          {LanguagePreview && (
            <Route path="/language-preview">
              <Suspense fallback={<p className="p-8">Loading preview…</p>}>
                <LanguagePreview />
              </Suspense>
            </Route>
          )}
          <Route path={/^\/about\/?$/} component={Legal} />
          <Route component={NotFound} />
        </Switch>
      </div>
      <Footer
        onDeleteAccount={account ? () => setDeleteAccountOpen(true) : undefined}
      />
      <OnboardingDialog
        isSampleMode={isSampleMode}
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        onStart={() => {
          setOnboardingOpen(false);
          navigate("/planner");
          window.setTimeout(() => {
            document
              .querySelector<HTMLInputElement>('[data-testid="input-topic"]')
              ?.focus();
          }, 100);
        }}
      />
      <AccountAccessDialog
        open={accountDialogOpen}
        onOpenChange={setAccountDialogOpen}
      />
      <DeleteAccountDialog
        open={deleteAccountOpen}
        onOpenChange={setDeleteAccountOpen}
      />
    </div>
  );
}

function App() {
  if (
    UnitPlanningPreview &&
    window.location.pathname ===
      `${import.meta.env.BASE_URL}unit-planning-preview`
  ) {
    return (
      <Suspense fallback={<p className="p-8">Loading unit preview…</p>}>
        <UnitPlanningPreview />
      </Suspense>
    );
  }

  if (
    LanguagePreview &&
    window.location.pathname === `${import.meta.env.BASE_URL}language-preview`
  ) {
    return (
      <Suspense fallback={<p className="p-8">Loading preview…</p>}>
        <LanguagePreview />
      </Suspense>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AccountSessionProvider>
        <TooltipProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
          <Toaster />
        </TooltipProvider>
      </AccountSessionProvider>
    </QueryClientProvider>
  );
}

export default App;
