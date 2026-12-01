"use client";

import { useEffect, type RefObject } from "react";

/**
 * Keeps dropdown panels scrollable while a modal Sheet/Dialog holds Radix's
 * scroll lock. The lock's document-level wheel/touch handling (plus the
 * pointer-events:none it puts on <body>) leaves lists inside those overlays
 * without working wheel/touch scrolling — events may be prevented before the
 * browser's default scroll ever runs. While `open`, we listen at document
 * CAPTURE — ahead of every lock handler — and drive the list scroll ourselves:
 * preventDefault plus manual scrolling works whether or not native scrolling
 * was going to happen, so there is never a double scroll.
 */
export function usePanelScrollFix<T extends HTMLElement>(
  open: boolean,
  panelRef: RefObject<T | null>,
  listRef: RefObject<T | null>
) {
  useEffect(() => {
    if (!open) return;
    let lastY: number | null = null;

    const inPanel = (t: EventTarget | null) =>
      !!panelRef.current && t instanceof Node && panelRef.current.contains(t);

    const onWheel = (e: WheelEvent) => {
      const el = listRef.current;
      if (!inPanel(e.target) || !el || el.scrollHeight <= el.clientHeight || !e.cancelable) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollTop += e.deltaY;
    };

    const onTouchStart = (e: TouchEvent) => {
      lastY = inPanel(e.target) ? (e.touches[0]?.clientY ?? null) : null;
    };

    const onTouchMove = (e: TouchEvent) => {
      const el = listRef.current;
      const y = e.touches[0]?.clientY;
      if (!inPanel(e.target) || !el || lastY == null || y == null || el.scrollHeight <= el.clientHeight || !e.cancelable) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollTop += lastY - y;
      lastY = y;
    };

    document.addEventListener("wheel", onWheel, { capture: true, passive: false });
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: false });
    document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    return () => {
      document.removeEventListener("wheel", onWheel, { capture: true });
      document.removeEventListener("touchstart", onTouchStart, { capture: true });
      document.removeEventListener("touchmove", onTouchMove, { capture: true });
    };
  }, [open, panelRef, listRef]);
}
