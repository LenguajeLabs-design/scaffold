import { useRef, type FocusEvent } from "react";

/** Also restore focus for dialogs opened without a Radix DialogTrigger. */
export function useDialogFocusReturn(
  onOpenAutoFocus?: (event: Event) => void,
  onCloseAutoFocus?: (event: Event) => void,
  onFocusCapture?: (event: FocusEvent<HTMLDivElement>) => void,
) {
  const previous = useRef<HTMLElement | null>(null);
  const content = useRef<HTMLElement | null>(null);
  return {
    onFocusCapture(event: FocusEvent<HTMLDivElement>) {
      onFocusCapture?.(event);
      const root = event.currentTarget;
      const target = event.target;
      if (!(target instanceof HTMLElement) || !root.contains(target)) return;
      // FocusScope wraps with preventScroll. Reveal the new focus in each
      // scrollable dialog panel without moving the page behind it.
      let panel = target.parentElement;
      while (panel && root.contains(panel)) {
        if (
          /auto|scroll/.test(getComputedStyle(panel).overflowY) &&
          panel.scrollHeight > panel.clientHeight
        ) {
          const bounds = panel.getBoundingClientRect();
          const focused = target.getBoundingClientRect();
          if (focused.top < bounds.top + 8)
            panel.scrollTop += focused.top - bounds.top - 8;
          else if (focused.bottom > bounds.bottom - 8)
            panel.scrollTop += focused.bottom - bounds.bottom + 8;
        }
        if (panel === root) break;
        panel = panel.parentElement;
      }
    },
    onOpenAutoFocus(event: Event) {
      const focused =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const menuOwner = focused
        ?.closest('[role="menu"]')
        ?.getAttribute("aria-labelledby");
      previous.current =
        (menuOwner && document.getElementById(menuOwner)) || focused;
      content.current =
        event.target instanceof HTMLElement ? event.target : null;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus(event: Event) {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) return;
      event.preventDefault();
      // A completed action may intentionally move focus to a new result/field.
      const active = document.activeElement;
      if (active === document.body || content.current?.contains(active)) {
        if (previous.current?.isConnected) previous.current.focus();
      }
    },
  };
}
