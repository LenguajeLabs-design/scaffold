import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { loadGoogleSignIn } from "@/lib/google-sign-in";

let initializedClientId: string | undefined;
const credentialCallbacks = new Map<string, (credential: string) => void>();

interface GoogleSignInButtonProps {
  onCredential: (credential: string) => void | Promise<void>;
  label?: string;
}

export function GoogleSignInButton({
  onCredential,
  label = "Continue with Google",
}: GoogleSignInButtonProps) {
  // OAuth state must be printable ASCII; React UI IDs can contain Unicode.
  const [state] = useState(() => `scaffold-${crypto.randomUUID()}`);
  const button = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  callbackRef.current = onCredential;

  useEffect(() => {
    let cancelled = false;
    const container = button.current;
    setLoading(true);
    setError(null);

    async function initialize() {
      try {
        const { identity, clientId } = await loadGoogleSignIn();
        if (cancelled || !container) return;
        credentialCallbacks.set(state, (credential) => {
          void Promise.resolve()
            .then(() => callbackRef.current(credential))
            .catch(() => {
              if (!cancelled) {
                setError(
                  "We couldn’t connect that Google account. Please try again.",
                );
              }
            });
        });
        if (initializedClientId !== clientId) {
          identity.initialize({
            client_id: clientId,
            auto_select: false,
            callback: ({ credential, state: responseState }) => {
              if (responseState)
                credentialCallbacks.get(responseState)?.(credential);
            },
          });
          initializedClientId = clientId;
        }
        container.replaceChildren();
        identity.renderButton(container, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          width: String(
            Math.floor(Math.min(300, container.clientWidth || 300)),
          ),
          state,
        });
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Google sign-in could not load. Please try again.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initialize();
    return () => {
      cancelled = true;
      credentialCallbacks.delete(state);
      container?.replaceChildren();
    };
  }, [attempt, state]);

  return (
    <div className="space-y-2" aria-busy={loading}>
      {loading && (
        <div
          className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground"
          role="status"
        >
          <Loader2
            className="h-4 w-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          Loading Google sign-in…
        </div>
      )}
      <div
        ref={button}
        role="group"
        aria-label={label}
        className={loading ? "h-0 overflow-hidden" : "min-h-10 max-w-full"}
      />
      {error && (
        <div className="space-y-2">
          <p className="text-xs leading-relaxed text-destructive" role="alert">
            {error}
          </p>
          <button
            type="button"
            onClick={() => setAttempt((previous) => previous + 1)}
            className="inline-flex min-h-10 items-center rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Retry Google sign-in
          </button>
        </div>
      )}
    </div>
  );
}
