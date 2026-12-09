export function integer(name: string, fallback: number, minimum = 1, maximum = 100_000_000): number {
  const raw = process.env[name];
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`Invalid ${name} configuration`);
  }
  return value;
}

export const beta = {
  // Public mode removes the school-code prompt while retaining verified
  // account authentication and all server-side usage limits. Set this to
  // true for a closed beta or private school pilot.
  requireAccessCode: process.env.REQUIRE_ACCESS_CODE === "true",
  dailyLimit: integer("BETA_DAILY_LIMIT", 4),
  accountDailyLimit: integer("BETA_ACCOUNT_DAILY_LIMIT", 6),
  cooldownSeconds: integer("BETA_COOLDOWN_SECONDS", 30),
  adminCooldownSeconds: integer("ADMIN_COOLDOWN_SECONDS", 3),
  ipDailyLimit: integer("BETA_IP_DAILY_LIMIT", 40),
  globalDailyLimit: integer("GLOBAL_DAILY_GENERATION_LIMIT", 100),
  globalDailyTokens: integer("GLOBAL_DAILY_TOKEN_LIMIT", 1_000_000),
  globalLifetimeLimit: integer("GLOBAL_LIFETIME_GENERATION_LIMIT", 1_000),
  globalLifetimeTokens: integer("GLOBAL_LIFETIME_TOKEN_LIMIT", 10_000_000),
  concurrency: integer("GLOBAL_CONCURRENT_GENERATIONS", 3, 1, 20),
  duplicateSeconds: integer("GENERATION_DUPLICATE_SECONDS", 600, 120, 86400),
};
export const API_TIMEOUT_MS = 90_000;
export const LEASE_SECONDS = 180;
export function dailyLimitFor(actor: { kind: "guest" | "google" }): number {
  return actor.kind === "google" ? beta.accountDailyLimit : beta.dailyLimit;
}
export function dailyMessage(limit: number): string {
  return `Scaffold is in beta, and you've reached today's allowance of ${limit} successful generations. Your allowance resets at midnight UTC. Please contact Federico at hello@federicoorozco.co for additional access.`;
}
