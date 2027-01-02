import { randomUUID, timingSafeEqual } from "node:crypto";
import { privateHash, type Actor } from "./auth";
import type { PathwaySetupInput } from "../services/pathway-draft";

export const MAX_DRAFT_ATTEMPTS = 3;
const SESSION_MS = 2 * 60 * 60 * 1000;
function signature(input: PathwaySetupInput, actor: Actor, receipt: string) {
  return privateHash(
    "pathway-continuation",
    JSON.stringify([
      actor.id,
      receipt,
      input.curriculumText,
      input.title ?? "",
      input.gradeLevel,
      input.weeks,
      input.classProfile ?? "",
    ]),
  );
}
/** Signed continuation has only a nonce and expiry. No source or answers stored. */
export function createPathwaySession(input: PathwaySetupInput, actor: Actor) {
  const receipt = `${randomUUID()}.${Date.now() + SESSION_MS}`;
  return `${receipt}.${signature(input, actor, receipt)}`;
}
export function pathwayRetryGroup(
  token: string,
  input: PathwaySetupInput,
  actor: Actor,
): string | undefined {
  const match = /^([0-9a-f-]{36}\.(\d{13}))\.([0-9a-f]{64})$/.exec(token);
  if (
    !match ||
    Number(match[2]) <= Date.now() ||
    Number(match[2]) > Date.now() + SESSION_MS
  )
    return;
  const expected = signature(input, actor, match[1]);
  if (
    !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(match[3], "hex"))
  )
    return;
  return privateHash("pathway-attempt-group", `${actor.id}:${match[1]}`);
}
