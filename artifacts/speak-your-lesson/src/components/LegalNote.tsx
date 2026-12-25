const linkClass =
  "font-medium text-foreground underline underline-offset-2 hover:text-[var(--brand-blue-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function LegalLink({ section, children }: { section: string; children: string }) {
  // Opens in a new tab so an unsaved request on the planner isn't lost.
  return (
    <a
      href={`${import.meta.env.BASE_URL}about/#${section}`}
      target="_blank"
      rel="noopener"
      className={linkClass}
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** Shown wherever a teacher signs in or sends a request. */
export function LegalNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs leading-relaxed text-muted-foreground ${className}`}>
      By continuing, you agree to the <LegalLink section="terms">Terms</LegalLink>. See the{" "}
      <LegalLink section="privacy">Privacy policy</LegalLink> for how we handle your data.
    </p>
  );
}
