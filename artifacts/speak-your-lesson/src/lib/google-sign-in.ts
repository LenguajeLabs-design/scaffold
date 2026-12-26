import { resolveApiUrl } from "./api-base-url";

interface GoogleCredentialResponse {
  credential: string;
  state?: string;
}

export interface GoogleIdentityServices {
  initialize(options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select: boolean;
  }): void;
  renderButton(
    element: HTMLElement,
    options: {
      theme: string;
      size: string;
      text?: string;
      width?: string;
      state?: string;
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityServices } };
  }
}

export interface AccessConfig {
  googleClientId: string | null;
  dailyLimit: number;
  accountDailyLimit?: number;
  requireAccessCode: boolean;
  generationEnabled?: boolean;
}

let configPromise: Promise<AccessConfig> | undefined;
let libraryPromise: Promise<GoogleIdentityServices> | undefined;

// Share public configuration within this page, including its guest-cookie request.
// Failed requests are discarded so a later attempt can recover.
export function loadAccessConfig(): Promise<AccessConfig> {
  configPromise ??= fetch(resolveApiUrl("/api/access/config"), {
    credentials: "include",
    signal: AbortSignal.timeout(30_000),
  })
    .then(async (response) => {
      if (!response.ok) throw new Error("Sign-in settings could not load.");
      return (await response.json()) as AccessConfig;
    })
    .catch(() => {
      configPromise = undefined;
      throw new Error(
        "Sign-in settings could not load. Check your connection and try again.",
      );
    });
  return configPromise;
}

export function loadGoogleIdentityServices(): Promise<GoogleIdentityServices> {
  const identity = window.google?.accounts?.id;
  if (identity) return Promise.resolve(identity);

  libraryPromise ??= new Promise<GoogleIdentityServices>((resolve, reject) => {
    // The HTML starts this download before React loads. Reuse it across mounts.
    const existing = document.querySelector<HTMLScriptElement>(
      "#google-identity-services",
    );
    const script = existing ?? document.createElement("script");
    const cleanup = () => {
      window.clearTimeout(timeout);
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
    const onError = () => {
      cleanup();
      script.remove();
      reject(
        new Error(
          "Google sign-in could not load. Check your connection and try again.",
        ),
      );
    };
    const onLoad = () => {
      const loaded = window.google?.accounts?.id;
      if (!loaded) {
        onError();
        return;
      }
      cleanup();
      resolve(loaded);
    };
    const timeout = window.setTimeout(onError, 15_000);
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    if (!existing) {
      script.id = "google-identity-services";
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      document.head.appendChild(script);
    }
  }).catch((error: unknown) => {
    libraryPromise = undefined;
    throw error;
  });
  return libraryPromise;
}

export async function loadGoogleSignIn() {
  // The OAuth client ID is public. Baking it into production removes the API
  // cold start from button rendering; the server still verifies every token.
  const publicClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  const [identity, clientId] = await Promise.all([
    loadGoogleIdentityServices(),
    publicClientId
      ? Promise.resolve(publicClientId)
      : loadAccessConfig().then((config) => config.googleClientId),
  ]);
  if (!clientId) throw new Error("Google sign-in has not been configured yet.");
  return { identity, clientId };
}
