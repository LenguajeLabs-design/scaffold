import { resolveApiUrl } from "./api-base-url";

export type PrintTarget = "teacher" | "student";
export function createFirstPrintTimer(
  now = () => performance.now(),
  emit: (durationMs: number, printTarget: PrintTarget) => void = (
    durationMs,
    printTarget,
  ) => {
    void fetch(resolveApiUrl("/api/events"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      keepalive: true,
      body: JSON.stringify({
        event: "first_print_opened",
        surface: "planner",
        durationMs,
        printTarget,
      }),
    }).catch(() => {});
  },
) {
  let started: number | undefined;
  let ready = false;
  return {
    start() {
      started = now();
      ready = false;
    },
    ready() {
      if (started !== undefined) ready = true;
    },
    cancel() {
      started = undefined;
      ready = false;
    },
    print(target: PrintTarget) {
      if (started === undefined || !ready) return;
      const duration = Math.round(now() - started);
      started = undefined;
      ready = false;
      if (
        Number.isSafeInteger(duration) &&
        duration >= 0 &&
        duration <= 86_400_000
      ) {
        try {
          emit(duration, target);
        } catch {
          /* Timing never blocks printing. */
        }
      }
    },
  };
}
