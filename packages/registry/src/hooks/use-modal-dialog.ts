"use client";

import { useEffect, useRef, type PointerEvent, type SyntheticEvent } from "react";

/**
 * Drives a native <dialog> from React state. The browser supplies the focus
 * trap, the top layer, Escape and focus return; this hook adds controlled
 * open/close, backdrop dismissal and a scroll lock that does not shift layout.
 */
export function useModalDialog(open: boolean, onOpenChange: (open: boolean) => void) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const { overflow, paddingRight } = root.style;
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
    return () => {
      root.style.overflow = overflow;
      root.style.paddingRight = paddingRight;
    };
  }, [open]);

  return {
    ref,
    onCancel: (event: SyntheticEvent) => {
      // Escape inside a nested popover or select must not close the dialog.
      if (event.target !== ref.current) return;
      event.preventDefault();
      onOpenChange(false);
    },
    onPointerDown: (event: PointerEvent) => {
      // The dialog element is only the direct target when the backdrop is hit.
      if (event.target === ref.current) onOpenChange(false);
    },
  };
}
