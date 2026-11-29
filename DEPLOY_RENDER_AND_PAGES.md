# Deploy Scaffold with Render + GitHub Pages at scaffolded.app

This is the lowest-friction path for the current codebase:

- `Render` runs the Express API
- `GitHub Pages` serves the React frontend

## 1. Deploy the backend on Render

1. Push this repo to GitHub.
2. In Render, create a new `Web Service`.
3. Select this repository.
4. Render should detect `render.yaml` automatically.
5. Set these environment variables in Render:

| Variable | Value |
|---|---|
| `OPENAI_API_KEY` | Your OpenAI API key |
| `VALID_ACCESS_CODES` | School access codes, separated by commas; used when private-beta access is enabled |
| `REQUIRE_ACCESS_CODE` | Set `true` for a closed school pilot; leave `false` for lower-friction public access |
| `GOOGLE_CLIENT_ID` | Web OAuth client ID from Google Cloud; this identifier is public, not a secret |
| `ADMIN_EMAILS` | Comma-separated Google account emails allowed to test without the public daily limit |
| `USAGE_HASH_SECRET` | A random 32+-character server secret for irreversible usage identifiers |
| `DATABASE_URL` | PostgreSQL connection string used for durable quotas, account records, and saved lessons |
| `GENERATION_ENABLED` | Set `true` to permit generation; set `false` to stop all paid calls immediately |
| `TRUST_PROXY` | Set `3` on this Render service; verified on both public hostnames with forged-header probes |
| `CORS_ALLOWED_ORIGINS` | `https://scaffolded.app` |

### Notes

- The backend health check is `GET /api/healthz`
- The service will listen on Render's provided `PORT`
- You do not need Replit AI integration variables on Render anymore

## 2. Point the frontend at Render

The frontend now supports a configurable API base URL with `VITE_API_BASE_URL`.

Example:

```bash
VITE_API_BASE_URL=https://scaffold-api.onrender.com
```

## 3. Connect GitHub Pages to Render

After Render gives you the backend URL:

1. Open the GitHub repository.
2. Go to `Settings` > `Secrets and variables` > `Actions` > `Variables`.
3. Create a repository variable named `VITE_API_BASE_URL`.
4. Set its value to the full Render URL, for example `https://scaffold-api.onrender.com`.

This URL is public configuration, not a secret. The OpenAI API key stays only on Render.

### Account sign-in

The Pages workflow reads the public Google OAuth client ID from
`/api/access/config` and builds it into the frontend as `VITE_GOOGLE_CLIENT_ID`.
This lets the Google button appear while the API is still starting. For local
or manual builds, set `VITE_GOOGLE_CLIENT_ID` to the same public ID as the API's
`GOOGLE_CLIENT_ID`; if omitted, the browser fetches it from the API. No Google
client secret belongs in this variable. The Google library loads asynchronously
from Google's servers and is shared across sign-in screens, with loading and
retry states if the connection is slow or blocked.

Production opens directly into the planning experience with no account or
school access code. Teachers can generate a useful plan first, then choose
“Continue with Google” to save it across devices. Anonymous personal usage uses
a server-issued, signed, HttpOnly cookie that persists for one year in the same
browser. Separate connection-level attempt limits remain; verified Google accounts can retrieve
their saved lesson library later.

For a closed school pilot, set `REQUIRE_ACCESS_CODE=true` and provide
`VALID_ACCESS_CODES=SUZHOU` on the Render API. The frontend will then show the
access-code field after Google sign-in. `VITE_ACCESS_GATE_ENABLED=false` remains
reserved for an intentionally sample-only site; it does not enable public live
generation.

Set `ADMIN_EMAILS` only in Render, never in a Pages variable or source file.
Codes, the admin allowlist, database URL, hash secret, and OpenAI key must
never be placed in frontend build variables. Replit secrets do not
automatically transfer to Render.

### Admin account view

Allowlisted administrators can open `https://scaffolded.app/admin` and sign in
with Google to view verified account emails, signup and last-activity times,
saved-lesson counts, and update opt-in status. The server enforces the
`ADMIN_EMAILS` allowlist; the dashboard does not expose lesson content.

Create a Google OAuth **Web application** client and add both the production
GitHub Pages URL and local development URL to its authorized JavaScript origins.
The browser receives an ID token, but the API verifies its signature and
audience before it checks `ADMIN_EMAILS`. Google recommends server-side ID-token
verification for this flow: [Google Identity documentation](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).

### Beta safety defaults

The API defaults to four successful generations per guest browser and six per
verified Google account per UTC day, shared across Planner and Copilot. Google
account usage follows the verified account across devices. Guest and account
allowances remain separate. A 30-second public cooldown, a smaller admin
cooldown, three concurrent calls, and both daily and lifetime emergency ceilings
also apply. These values are server-only environment
variables: `BETA_DAILY_LIMIT` (guest, default 4), `BETA_ACCOUNT_DAILY_LIMIT`
(verified Google account, default 6), `BETA_COOLDOWN_SECONDS`,
`ADMIN_COOLDOWN_SECONDS`, `BETA_IP_DAILY_LIMIT`,
`GLOBAL_CONCURRENT_GENERATIONS`, `GLOBAL_DAILY_GENERATION_LIMIT`,
`GLOBAL_DAILY_TOKEN_LIMIT`, `GLOBAL_LIFETIME_GENERATION_LIMIT`,
`GLOBAL_LIFETIME_TOKEN_LIMIT`, and `GENERATION_DUPLICATE_SECONDS`.
`LESSON_PLAN_MAX_TOKENS` and `CLASSROOM_COPILOT_MAX_TOKENS` cap each provider
response; their safe defaults are 3,000 and 1,200 tokens respectively.

Every generation reserves its maximum token budget before OpenAI is called.
Personal allowances count only successfully validated output. Provider errors,
timeouts, malformed JSON, invalid response schemas and abandoned requests do not
consume a personal generation. Global call/token reservations and IP attempt
counts are never refunded: failures may still incur cost. Cooldowns, duplicate
request keys, active-request leases and concurrency limits also remain enforced.
A failed prompt may be retried with a new request key after the cooldown.

Production must use `https://api.scaffolded.app` for `VITE_API_BASE_URL` so the
API cookie is same-site with `https://scaffolded.app`. All API fetches that
bootstrap or use a guest session include credentials; CORS allows credentials
only for the configured frontend origin and exposes `Retry-After`. The cookie
is signed with the existing `USAGE_HASH_SECRET`; preserve that secret across
replicas and deployments. Clearing browser cookies creates a new guest identity,
but does not reset the IP or global spending controls.

Production probes on 2026-11-28 measured three appended forwarding entries on
both `api.scaffolded.app` and the direct Render hostname. The old `TRUST_PROXY=1`
selected a proxy address. This service now uses `TRUST_PROXY=3`; forged prefixes
remain outside the trusted hops. Keep the count explicit, never `true`, and
re-verify if the ingress topology changes. Privacy-safe blocked-request logs
record hop counts and whether the resolved IP matches the edge client header; do not log raw IPs, cookies or forwarded headers. Guests no
longer inherit old IP-based personal usage. Existing global budget totals and
IP attempt history are retained unchanged. Logs contain
event type, hashed account/connection IDs, beta/admin traffic type, model, and
provider usage tokens when returned; they never contain lesson text, email,
student data, access codes, or API keys.

Deploy the API before the frontend when introducing `/api/access/validate` or
the account save endpoints. The API creates the `scaffold_accounts` and
`scaffold_saved_lessons` tables on startup if they do not already exist.
Confirm the API health endpoint, invalid-code rejection, and valid-code sign-in;
then generate a fictional lesson from the production frontend to verify AI and
CORS configuration. Code validation does not consume generation allowance.

## 4. Enable GitHub Pages

1. Go to `Settings` > `Pages`.
2. Under `Build and deployment`, choose `GitHub Actions` as the source.
3. Open the `Actions` tab and run `Deploy frontend to GitHub Pages`, or push a new commit to `main`.

The workflow builds with the correct `/` base path and publishes
`artifacts/speak-your-lesson/dist/public` automatically.

The build emits real directory entry points for `/planner/`,
`/classroom-copilot/`, and `/about/`, plus a separate `noindex` `404.html`.
Keep the generated route files and metadata intact when publishing; copying the
homepage over `404.html` would undo the distinct missing-page metadata.

## 5. Local production build

To test the same frontend build locally:

```bash
BASE_PATH=/ VITE_API_BASE_URL=https://api.scaffolded.app pnpm --filter @workspace/speak-your-lesson run build
```

The built frontend will be written to:

```bash
artifacts/speak-your-lesson/dist/public
```

## 6. Connect scaffolded.app in Porkbun

After GitHub Pages and Render are deployed, add these DNS records in Porkbun:

- Apex/root `A` records for `@` to GitHub Pages: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, and `185.199.111.153`.
- `CNAME` record for `www` to `lenguajelabs-design.github.io`.
- `CNAME` record for `api` to the Render hostname for the `scaffold-api` service.

In GitHub, set the Pages custom domain to `scaffolded.app` and enable HTTPS after DNS verification. Update the Render `CORS_ALLOWED_ORIGINS` value to `https://scaffolded.app`.

## 7. Expected production URLs

- Frontend: `https://scaffolded.app`
- Backend: `https://api.scaffolded.app` (or the Render hostname before the API custom domain is configured)

## 8. Normal update workflow

After migration, updates no longer require Replit Agent:

1. Make changes locally with Codex.
2. Review and test them locally.
3. Commit and push them to GitHub.
4. Render redeploys the API and GitHub Actions redeploys the frontend.
