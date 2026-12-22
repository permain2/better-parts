"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

const EDGE = 8;

/**
 * Native popover (top layer, light dismiss, Escape) placed next to its trigger.
 * Flips above when there is no room below and stays inside the viewport.
 *
 *   const pop = useAnchoredPopover({ align: "end" });
 *   <button {...pop.triggerProps}>Open</button>
 *   <div {...pop.panelProps} className={cn(popoverClass, "w-64")}>...</div>
 */
export function useAnchoredPopover({
  align = "start",
  gap = 6,
}: { align?: "start" | "end"; gap?: number } = {}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const rect = trigger.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const fitsBelow = rect.bottom + gap + height <= window.innerHeight - EDGE;
    const fitsAbove = rect.top - gap - height >= EDGE;
    const below = fitsBelow || !fitsAbove;
    const wanted = align === "start" ? rect.left : rect.right - width;
    const maxLeft = window.innerWidth - width - EDGE;
    panel.style.left = `${Math.max(EDGE, Math.min(wanted, maxLeft))}px`;
    panel.style.top = `${below ? rect.bottom + gap : rect.top - gap - height}px`;
    panel.dataset.side = below ? "bottom" : "top";
  }, [align, gap]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onBeforeToggle = (event: Event) => {
      const opening = (event as ToggleEvent).newState === "open";
      setOpen(opening);
      if (opening) requestAnimationFrame(place);
    };
    panel.addEventListener("beforetoggle", onBeforeToggle);
    return () => panel.removeEventListener("beforetoggle", onBeforeToggle);
  }, [place]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { capture: true, passive: true });
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, { capture: true });
    };
  }, [open, place]);

  const close = useCallback(() => {
    if (panelRef.current?.matches(":popover-open")) panelRef.current.hidePopover();
  }, []);

  return {
    open,
    close,
    triggerRef,
    panelRef,
    triggerProps: {
      ref: triggerRef,
      type: "button" as const,
      popoverTarget: id,
      "aria-expanded": open,
      "aria-controls": id,
    },
    panelProps: { ref: panelRef, id, popover: "auto" as const },
  };
}

/** Shared surface for popover panels: resets the browser defaults and animates in both directions. */
export const popoverClass =
  "fixed inset-auto m-0 overflow-hidden rounded-xl border border-border bg-popover p-0 text-[13px] text-popover-foreground shadow-pop " +
  "opacity-0 transition-[opacity,transform,display,overlay] duration-150 ease-[var(--ease-out-quint)] transition-discrete " +
  "-translate-y-1 data-[side=top]:translate-y-1 open:translate-y-0 open:opacity-100 " +
  "starting:open:-translate-y-1 starting:open:opacity-0 data-[side=top]:starting:open:translate-y-1";
