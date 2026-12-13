import { useEffect, useRef } from "react";

export type HotkeyMap = Partial<Record<string, (event: KeyboardEvent) => void>>;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

const isOverlayOpen = () => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;

// Keys are lower-case `event.key` values, with "mod+" for Cmd on macOS and Ctrl elsewhere.
// Single-key shortcuts are ignored while typing or while a dialog or menu is open.
export function useHotkeys(map: HotkeyMap) {
  const latest = useRef(map);
  useEffect(() => {
    latest.current = map;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey) {
        latest.current[`mod+${key}`]?.(event);
        return;
      }
      if (isTyping(event.target) || isOverlayOpen()) return;
      // Enter on a focused button or link already activates it.
      if (key === "enter" && event.target instanceof Element && event.target.closest("button, a")) return;
      const handler = latest.current[key];
      if (handler) {
        event.preventDefault();
        handler(event);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
