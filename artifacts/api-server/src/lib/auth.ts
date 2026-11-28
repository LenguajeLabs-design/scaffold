import { createHmac, randomUUID } from "node:crypto";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import type { Request, Response } from "express";
import { isValidCode } from "./access-codes";
import { beta } from "../config/beta";

const google = new OAuth2Client();
export interface Actor { id: string; kind: "guest" | "google"; admin: boolean; email?: string }
export class AccessError extends Error {}

export const GUEST_COOKIE = process.env.NODE_ENV === "production" ? "__Host-scaffold_guest" : "scaffold_guest";
// Signed, host-only cookie: the server chooses the identity, never the IP or browser.
// Keep USAGE_HASH_SECRET stable across deploys and replicas.
export function ensureGuestSession(req: Request, res: Response): string {
  const existing: unknown = req.signedCookies?.[GUEST_COOKIE];
  if (typeof existing === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(existing)) return existing;
  const id = randomUUID();
  res.cookie(GUEST_COOKIE, id, {
    signed: true, httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/", maxAge: 365 * 24 * 60 * 60 * 1000,
  });
  req.signedCookies = { ...req.signedCookies, [GUEST_COOKIE]: id };
  return id;
}

export function privateHash(kind: string, value: string): string {
  const secret = process.env.USAGE_HASH_SECRET;
  if (!secret || secret.length < 32) throw new Error("USAGE_HASH_SECRET must contain at least 32 characters");
  return createHmac("sha256", secret).update(`${kind}:${value}`).digest("hex");
}
export function actorFromClaims(claims: TokenPayload): Actor {
  if (!claims.sub || !claims.email || claims.email_verified !== true) throw new AccessError("Sign in with a verified Google account.");
  const email = claims.email.toLowerCase();
  const allowlist = (process.env.ADMIN_EMAILS ?? "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean);
  // Google must be authoritative for the email before email-based privilege is granted.
  const authoritativeEmail = email.endsWith("@gmail.com") || Boolean(claims.hd);
  return {
    id: privateHash("google-sub", claims.sub),
    kind: "google",
    admin: authoritativeEmail && allowlist.includes(email),
    email,
  };
}
export async function authenticate(req: Request, options: { requireAccount?: boolean } = {}): Promise<Actor> {
  const authorization = req.get("authorization") ?? "";
  // Personal guest usage belongs to this browser. IP abuse limits remain separate.
  if (!authorization) {
    if (options.requireAccount) throw new AccessError("Sign in with a verified Google account to use the live beta.");
    if (beta.requireAccessCode && !isValidCode(req.body?.accessCode ?? req.get("x-scaffold-access-code"))) {
      throw new AccessError("Enter the beta access code to continue.");
    }
    if (!req.res) throw new Error("Guest session response is unavailable");
    return { id: privateHash("guest-id", ensureGuestSession(req, req.res)), kind: "guest", admin: false };
  }
  if (!/^Bearer [A-Za-z0-9._-]{100,8192}$/.test(authorization)) throw new AccessError("Invalid sign-in session. Please try again.");
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("GOOGLE_CLIENT_ID is required");
  let claims: TokenPayload | undefined;
  try {
    const ticket = await google.verifyIdToken({ idToken: authorization.slice(7), audience: clientId });
    claims = ticket.getPayload();
  } catch {
    throw new AccessError("Your sign-in has expired or is invalid. Please sign in again.");
  }
  if (!claims) throw new AccessError("Please sign in again.");
  const actor = actorFromClaims(claims);
  if (beta.requireAccessCode && !actor.admin && !isValidCode(req.body?.accessCode ?? req.get("x-scaffold-access-code"))) {
    throw new AccessError("Invalid or missing beta access code.");
  }
  return actor;
}
