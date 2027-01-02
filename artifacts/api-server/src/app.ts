import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
const allowedOrigins = (process.env["CORS_ALLOWED_ORIGINS"] ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Render public ingress was measured on both production hostnames: three
// appended forwarding entries. Trust only the explicit hop count; trusting all
// forwarded entries lets callers choose their own apparent IP.
const trustedProxyHops = Number(process.env.TRUST_PROXY ?? "0");
if (!Number.isInteger(trustedProxyHops) || trustedProxyHops < 0 || trustedProxyHops > 3) {
  throw new Error("TRUST_PROXY must be an integer from 0 to 3");
}
app.set("trust proxy", trustedProxyHops);
app.use(cookieParser(process.env.USAGE_HASH_SECRET));
logger.info({ trustedProxyHops }, "Proxy configuration");

// Security headers: X-Content-Type-Options, X-Frame-Options, HSTS, etc.
// contentSecurityPolicy is disabled here because the frontend is served from a
// separate Vite origin during development; the Vite build handles its own CSP.
app.use(helmet({ contentSecurityPolicy: false }));

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Keep local development easy while allowing production to restrict requests
// to approved frontend origins such as GitHub Pages.
app.use(
  cors({
    credentials: true,
    exposedHeaders: ["Retry-After"],
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin) || (process.env.NODE_ENV !== "production" && allowedOrigins.length === 0)) {
        callback(null, true);
        return;
      }

      logger.warn({ origin }, "Blocked request from disallowed CORS origin");
      callback(new Error("Origin not allowed by CORS"));
    },
  }),
);

// Limit request body size to prevent large payload abuse.
// A shared plan carries a whole lesson, so its route alone accepts a larger
// (still bounded) body. The parser below skips bodies already parsed here.
app.use("/api/shares", express.json({ limit: "64kb" }));
// Unit text plus JSON escaping/answers and dense saved pathways need a bounded
// larger envelope. Field and complete prompt limits remain enforced by routes.
app.use(["/api/pathway", "/api/account/units"], express.json({ limit: "192kb" }));
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// Global rate limit: 60 requests per 15 minutes per IP.
// Acts as a flood / DDoS backstop across all endpoints.
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    skip: (req) => req.path === "/api/healthz",
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "This network is sending too many requests. Wait a few minutes and try again.", code: "network_rate_limit" },
  }),
);

app.use("/api", router);

app.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const pathwayRequest = /^\/api\/(?:pathway(?:\/|$)|account\/units(?:\/|$))/.test(_req.path);
  if (pathwayRequest && typeof _err === "object" && _err !== null && "type" in _err && _err.type === "entity.too.large") {
    res.status(413).json({ error: "This request is too large. Shorten the unit text or pathway and try again.", code: "request_too_large" });
    return;
  }
  res.status(400).json({ error: "The request could not be processed." });
});

export default app;
