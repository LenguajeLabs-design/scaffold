import { ApiError, customFetch } from "@workspace/api-client-react";
import { prepareSharedPlan, readSharedPlan, SharedPlanTooLargeError, type SharedPlanSnapshot } from "./shared-plan";

/** Query parameter for stored, expiring share links. Old links use `share`. */
export const SHARE_LINK_PARAM = "s";
/** Its own page, so a posted link gets its own preview and keeps its code. */
export const SHARED_PLAN_PATH = "/shared";
const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
/** Matches the server's limit on a stored plan. */
export const MAX_SHARE_BYTES = 60_000;

export interface ShareLink {
  id: string;
  title: string;
  createdAt: string;
  expiresAt: string;
}

export class ShareLinkError extends Error {}

function messageFrom(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const data = error.data as { error?: unknown } | null;
    if (data && typeof data.error === "string") return data.error;
  }
  return fallback;
}

export function shareLinkUrl(id: string): string {
  const url = new URL(`${import.meta.env.BASE_URL.replace(/\/$/, "")}${SHARED_PLAN_PATH}/`, window.location.origin);
  url.searchParams.set(SHARE_LINK_PARAM, id);
  return url.toString();
}

/** True for both stored links and older links that carry the plan. */
export function hasShareParam(): boolean {
  const params = new URL(window.location.href).searchParams;
  return params.has("share") || params.has(SHARE_LINK_PARAM);
}

export function shareIdFromUrl(): string | null {
  const id = new URL(window.location.href).searchParams.get(SHARE_LINK_PARAM);
  return id && SHARE_ID.test(id) ? id : id ? "" : null;
}

export async function createShareLink(plan: SharedPlanSnapshot): Promise<ShareLink> {
  const prepared = prepareSharedPlan(plan);
  if (new TextEncoder().encode(JSON.stringify(prepared)).length > MAX_SHARE_BYTES) {
    throw new ShareLinkError(new SharedPlanTooLargeError().message);
  }
  try {
    const { share } = await customFetch<{ share: ShareLink }>("/api/shares", {
      method: "POST",
      body: JSON.stringify({ plan: prepared }),
      responseType: "json",
    });
    return share;
  } catch (error) {
    throw new ShareLinkError(messageFrom(error, "We couldn’t create a share link. Copy the plan or print it to share it instead."));
  }
}

/** Returns null when the link was turned off, has expired, or isn't valid. */
export async function openShareLink(id: string): Promise<{ plan: SharedPlanSnapshot; expiresAt: string } | null> {
  if (!SHARE_ID.test(id)) return null;
  try {
    const result = await customFetch<{ plan: unknown; expiresAt: string }>(`/api/shares/${id}`, {
      responseType: "json",
      credentials: "omit",
    });
    const plan = readSharedPlan(result.plan);
    return plan ? { plan, expiresAt: result.expiresAt } : null;
  } catch {
    return null;
  }
}

export async function listShareLinks(): Promise<ShareLink[]> {
  const { shares } = await customFetch<{ shares: ShareLink[] }>("/api/shares", { responseType: "json" });
  return Array.isArray(shares) ? shares : [];
}

export async function turnOffShareLink(id: string): Promise<void> {
  try {
    await customFetch(`/api/shares/${id}`, { method: "DELETE" });
  } catch (error) {
    throw new ShareLinkError(messageFrom(error, "We couldn’t turn off that link. Try again."));
  }
}

export function formatShareExpiry(expiresAt: string): string {
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime())
    ? "in 30 days"
    : date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

/** Ordinary links only: no social media scripts or trackers load in Scaffold. */
export function socialShareLinks(url: string, text: string): { name: string; href: string }[] {
  const link = encodeURIComponent(url);
  const message = encodeURIComponent(text);
  return [
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${link}` },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${link}` },
    { name: "X", href: `https://twitter.com/intent/tweet?text=${message}&url=${link}` },
    { name: "WhatsApp", href: `https://wa.me/?text=${message}%20${link}` },
    { name: "Email", href: `mailto:?subject=${message}&body=${message}%0A${link}` },
  ];
}
