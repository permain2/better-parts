"use client";

import { useId, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { cn } from "@/lib/utils";

export type SlideOverProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  /** Stays visible while the body scrolls. */
  footer?: ReactNode;
  /** Extra controls next to the close button, for example previous and next. */
  actions?: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
};

const sizes = { sm: "sm:max-w-sm", md: "sm:max-w-md", lg: "sm:max-w-xl" } as const;

/**
 * Panel from the right on desktop, sheet from the bottom on phones. Built on
 * <dialog>, so focus is trapped and returned by the browser.
 */
export function SlideOver({ open, onOpenChange, title, description, children, footer, actions, size = "md", className }: SlideOverProps) {
  const id = useId();
  const { ref, ...dialogProps } = useModalDialog(open, onOpenChange);

  return (
    <dialog
      ref={ref}
      {...dialogProps}
      data-slot="slide-over"
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      className={cn(
        "fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none flex-col overflow-hidden border-t border-border bg-card p-0 text-[13px] text-card-foreground open:flex",
        "rounded-t-xl sm:inset-y-0 sm:right-0 sm:left-auto sm:h-dvh sm:max-h-none sm:rounded-none sm:border-t-0 sm:border-l",
        sizes[size],
        "translate-y-full transition-[translate,display,overlay] duration-260 ease-[var(--ease-out-quint)] transition-discrete open:translate-y-0 starting:open:translate-y-full",
        "sm:translate-x-full sm:translate-y-0 sm:open:translate-x-0 sm:starting:open:translate-x-full sm:starting:open:translate-y-0",
        "backdrop:bg-transparent backdrop:transition-[background-color] backdrop:duration-260 open:backdrop:bg-black/30 dark:open:backdrop:bg-black/55",
        className,
      )}
    >
      <header className="flex items-start gap-2 border-b border-border py-3 pr-3 pl-5">
        <div className="min-w-0 flex-1 py-1">
          <h2 id={`${id}-title`} className="truncate text-sm font-medium">
            {title}
          </h2>
          {description && (
            <p id={`${id}-description`} className="mt-0.5 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {actions}
        <button
          type="button"
          aria-label="Close"
          onClick={() => onOpenChange(false)}
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <XIcon aria-hidden className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      {footer && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </footer>
      )}
    </dialog>
  );
}
