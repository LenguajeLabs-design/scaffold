import { createRoot } from "react-dom/client";
import { setBaseUrl, setAuthTokenGetter } from "@workspace/api-client-react";
import App from "./App";
import { getCredential } from "./lib/auth-session";
import { getApiBaseUrl } from "./lib/api-base-url";
import { captureCampaignAttribution } from "./lib/analytics";
import { loadGoogleIdentityServices } from "./lib/google-sign-in";
import "./index.css";

setBaseUrl(getApiBaseUrl());
setAuthTokenGetter(getCredential);
captureCampaignAttribution();
// Keep the shared loader alive when a sign-in form is closed or remounted.
void loadGoogleIdentityServices().catch(() => undefined);

createRoot(document.getElementById("root")!).render(<App />);
