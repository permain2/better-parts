"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Asymmetric grid whose hairlines light up near the pointer. One listener
 * writes CSS variables for every cell, so neighbouring edges respond too and
 * React never re-renders. Touch and reduced-motion users get plain hairlines.
 */
export function BentoGrid({ className, children, ...props }: ComponentPropsWithoutRef<"div">) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const grid = ref.current;
    if (!grid || !window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const cell of grid.querySelectorAll<HTMLElement>("[data-slot=bento-cell]")) {
          const rect = cell.getBoundingClientRect();
          cell.style.setProperty("--x", `${event.clientX - rect.left}px`);
          cell.style.setProperty("--y", `${event.clientY - rect.top}px`);
        }
      });
    };
    grid.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      grid.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div className="@container">
      <div
        ref={ref}
        data-slot="bento-grid"
        className={cn("group/bento grid grid-cols-1 gap-3 @xl:grid-cols-6 @xl:gap-4", className)}
        {...props}
      >
        {children}
      </div>
    </div>
  );
}

const spans = {
  2: "@xl:col-span-2",
  3: "@xl:col-span-3",
  4: "@xl:col-span-4",
  6: "@xl:col-span-6",
} as const;

export type BentoCellProps = {
  title: string;
  description: ReactNode;
  /** Columns out of six from the xl container width up. Rows should add up to six. */
  span?: keyof typeof spans;
  /** A real piece of interface. Leave out decorative illustrations. */
  visual?: ReactNode;
  /** `sunken` drops the cell to the muted surface for rhythm. */
  surface?: "raised" | "sunken";
  href?: string;
  className?: string;
};

export function BentoCell({ title, description, span = 2, visual, surface = "raised", href, className }: BentoCellProps) {
  return (
    <article
      data-slot="bento-cell"
      className={cn(
        "relative isolate flex min-w-0 flex-col overflow-hidden rounded-xl border border-border",
        surface === "raised" ? "bg-card" : "bg-muted",
        "before:pointer-events-none before:absolute before:-inset-px before:z-10 before:rounded-[inherit] before:p-px before:opacity-0 before:transition-opacity before:duration-300 group-hover/bento:before:opacity-100",
        "before:bg-[radial-gradient(220px_circle_at_var(--x,-999px)_var(--y,-999px),var(--foreground),transparent)]",
        "before:[mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)]",
        href && "transition-colors hover:bg-accent/40",
        spans[span],
        className,
      )}
    >
      {visual && <div className="min-h-0 flex-1 p-4 pb-0">{visual}</div>}
      <div className="p-4 pt-3.5">
        <h3 className="text-sm font-medium">
          {href ? (
            <a href={href} className="after:absolute after:inset-0">
              {title}
            </a>
          ) : (
            title
          )}
        </h3>
        <p className="mt-1 max-w-[52ch] text-[13px] leading-relaxed text-pretty text-muted-foreground">{description}</p>
      </div>
    </article>
  );
}
