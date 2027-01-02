import { useEffect, useRef } from "react";

const message =
  "Unsaved pathway changes and any answers are only on this page. Leaving or reloading clears these changes. Leave anyway?";
/** Memory-only warning: no draft, source or answers are written to history/storage. */
export function useUnfinishedPathway(active: boolean) {
  const approved = useRef(false);
  const confirmLeave = () => {
    if (!active || window.confirm(message)) {
      approved.current = true;
      return true;
    }
    return false;
  };
  useEffect(() => {
    if (!active) return;
    approved.current = false;
    const url = window.location.href,
      state = window.history.state;
    const push = window.history.pushState,
      replace = window.history.replaceState;
    const checkNavigation = (target?: string | URL | null) => {
      const destination =
        target == null ? null : new URL(String(target), window.location.href);
      if (
        approved.current ||
        destination === null ||
        (destination.origin === window.location.origin &&
          destination.pathname === window.location.pathname)
      )
        return true;
      if (window.confirm(message)) {
        approved.current = true;
        return true;
      }
      return false;
    };
    const guardedPush: History["pushState"] = function (
      this: History,
      data,
      unused,
      target,
    ) {
      if (checkNavigation(target)) push.call(this, data, unused, target);
    };
    const guardedReplace: History["replaceState"] = function (
      this: History,
      data,
      unused,
      target,
    ) {
      if (checkNavigation(target)) replace.call(this, data, unused, target);
    };
    window.history.pushState = guardedPush;
    window.history.replaceState = guardedReplace;
    const unload = (event: BeforeUnloadEvent) => {
      if (!approved.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const click = (event: MouseEvent) => {
      const link = (event.target as Element)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      const signOut = (event.target as Element)?.closest?.(
        'button[aria-label="Sign out"]',
      );
      if (
        !signOut &&
        (!link ||
          link.target === "_blank" ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          link.href === window.location.href)
      )
        return;
      if (
        !signOut &&
        link &&
        link.origin === window.location.origin &&
        link.pathname === window.location.pathname
      )
        return;
      if (window.confirm(message)) approved.current = true;
      else {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const pop = (event: PopStateEvent) => {
      if (window.confirm(message)) {
        approved.current = true;
        return;
      }
      event.stopImmediatePropagation();
      push.call(window.history, state, "", url);
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    window.addEventListener("popstate", pop, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
      window.removeEventListener("popstate", pop, true);
      if (window.history.pushState === guardedPush)
        window.history.pushState = push;
      if (window.history.replaceState === guardedReplace)
        window.history.replaceState = replace;
    };
  }, [active]);
  return confirmLeave;
}
