import { useCallback, useEffect, useState } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const FIRST_HOLD = 4600;
const HOLD = 5000;

/**
 * Steps through the support stages once, returns to the first, and stops.
 * Choosing a stage stops it. It waits for `ready`, and never starts by itself
 * when the visitor prefers reduced motion.
 */
export function useSupportFade(count: number, ready: boolean) {
  const [stage, setStage] = useState(0);
  // False in the prerendered HTML and on first paint, so both show the same thing.
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const query = window.matchMedia(QUERY);
    setPlaying(!query.matches);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setPlaying(false);
    };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!playing || !ready) return;
    const timer = window.setTimeout(
      () => {
        const next = (stage + 1) % count;
        setStage(next);
        if (next === 0) setPlaying(false);
      },
      stage === 0 ? FIRST_HOLD : HOLD,
    );
    return () => window.clearTimeout(timer);
  }, [playing, ready, stage, count]);

  const choose = useCallback((next: number) => {
    setPlaying(false);
    setStage(next);
  }, []);
  const toggle = useCallback(() => setPlaying((current) => !current), []);

  return { stage, playing, choose, toggle };
}
