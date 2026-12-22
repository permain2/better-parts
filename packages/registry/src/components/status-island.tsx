"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { BellIcon, CheckCircleIcon, CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type IslandAnswer = { id: string; label: string };

export type IslandActivity = {
  id: string;
  /** Short name of the task. One line in the pill, wraps when open. */
  label: string;
  detail?: string;
} & (
  | {
      state: "running";
      /** 0 to 100. Leave out until a real percentage exists. */
      progress?: number;
      /** Shown instead of the percentage, such as "4 min". */
      value?: string;
      /** What was just chosen. Undo is offered until you clear it, so clear it when the task commits. */
      chosen?: string;
    }
  | { state: "choice"; question: string; answers: readonly [IslandAnswer, IslandAnswer] }
  | { state: "success" }
  | { state: "error"; detail: string }
);

export type StatusIslandProps = {
  /** Everything in progress. The pill sorts by urgency and is gone when the list is empty. */
  activities: IslandActivity[];
  onAnswer?: (activityId: string, answerId: string) => void;
  onUndo?: (activityId: string) => void;
  onRetry?: (activityId: string) => void;
  onCancel?: (activityId: string) => void;
  /** A success has been shown for long enough, or was dismissed. Remove it from the list. */
  onDone?: (activityId: string) => void;
  /** Fixed to the top of the window by default. Pass `absolute` to keep it inside a panel. */
  className?: string;
};

const WIDE = 360;
const SHRINK_AFTER = 4000;
const IDLE = 1000;
const SWIPE = 24;

const urgency = { error: 0, choice: 1, success: 2, running: 3 } as const;

const icons = {
  running: { icon: CircleNotchIcon, className: "animate-spin text-muted-foreground motion-reduce:animate-none" },
  choice: { icon: BellIcon, className: "text-warning" },
  success: { icon: CheckCircleIcon, className: "text-success" },
  error: { icon: WarningCircleIcon, className: "text-destructive" },
} as const;

function reading(item: IslandActivity) {
  if (item.state === "choice") return { text: "Answer waiting", className: "text-warning" };
  if (item.state === "success") return { text: "Done", className: "text-success" };
  if (item.state === "error") return { text: "Failed", className: "text-destructive" };
  return { text: item.value ?? (item.progress === undefined ? "" : `${Math.round(item.progress)}%`), className: "text-muted-foreground" };
}

const nameOf = (item: IslandActivity, more = 0) => [item.label, reading(item).text, more > 0 && `${more} more`].filter(Boolean).join(", ");
const callOf = (item: IslandActivity) => `${item.id}:${item.state}`;

/** Start, halfway and end only. A percentage read out loud every second is noise. */
function announcement(item: IslandActivity) {
  if (item.state === "choice") return `${item.label}: ${item.question} An answer is waiting.`;
  if (item.state === "success") return `${item.label} is done. ${item.detail ?? ""}`;
  if (item.state === "error") return "";
  if (item.chosen) return `${item.label}: you chose ${item.chosen}. You can undo it.`;
  return `${item.label} ${(item.progress ?? 0) >= 50 ? "is halfway" : "has started"}.`;
}

function Row({ item, more, wrap }: { item: IslandActivity; more: number; wrap?: boolean }) {
  const { icon: Icon, className } = icons[item.state];
  const value = reading(item);
  return (
    <>
      <Icon aria-hidden weight={item.state === "running" ? "bold" : "fill"} className={cn("size-4 shrink-0", className)} />
      <span className={cn("min-w-0 font-medium", wrap ? "py-2.5 wrap-anywhere" : "truncate")}>{item.label}</span>
      {value.text && <span className={cn("ml-auto shrink-0 whitespace-nowrap", value.className)}>{value.text}</span>}
      {more > 0 && <span className={cn("shrink-0 rounded-full bg-accent px-1.5 text-xs leading-5 text-muted-foreground", !value.text && "ml-auto")}>+{more}</span>}
    </>
  );
}

const row = "flex items-center gap-2 px-3.5 text-left text-[13px]";
const action = "min-h-11 min-w-0 rounded-lg px-3 py-2 font-medium wrap-anywhere";
const quiet = `${action} border border-input transition-colors hover:bg-accent`;
const strong = `${action} bg-primary text-primary-foreground transition-opacity hover:opacity-90`;

export function StatusIsland({ activities, onAnswer, onUndo, onRetry, onCancel, onDone, className }: StatusIslandProps) {
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const [openId, setOpenId] = useState<string | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [lift, setLift] = useState(0);
  const [size, setSize] = useState({ compact: 0, header: 0, panel: 0, room: 0 });

  // Array sort is stable, so equally urgent activities keep the order they came in.
  const items = [...activities].sort((a, b) => urgency[a.state] - urgency[b.state]);
  const top = items[0];
  // An open pill stays on the activity it was opened for, even when another becomes more urgent.
  const opened = items.find((item) => item.id === openId);
  const expanded = Boolean(opened);
  const item = opened ?? top;
  const others = items.filter((entry) => entry !== item);
  const present = Boolean(top);
  const paused = hovered || focused;

  const calls = items.filter((entry) => entry.state === "choice" || entry.state === "error").map(callOf);
  const callList = JSON.stringify(calls);
  const pending = items.find((entry) => calls.includes(callOf(entry)) && !seen.includes(callOf(entry)));
  const pendingCall = pending && callOf(pending);
  const pendingId = pending?.id;

  const show = (id: string | null) => {
    setOpenId(id);
    setSeen(calls);
  };

  const latest = useRef({ show, onDone });
  useLayoutEffect(() => {
    latest.current = { show, onDone };
  });

  /* Size. The shell is animated between measured sizes, and nothing inside it is ever scaled. */
  const measure = useRef(() => {
    const next = {
      compact: Math.ceil(sizer.current?.getBoundingClientRect().width ?? 0),
      header: pill.current?.offsetHeight ?? 0,
      panel: panel.current?.offsetHeight ?? 0,
      room: root.current?.clientWidth ?? 0,
    };
    setSize((now) => (now.compact === next.compact && now.header === next.header && now.panel === next.panel && now.room === next.room ? now : next));
  });
  useLayoutEffect(() => measure.current());
  useEffect(() => {
    if (!present) return;
    const observer = new ResizeObserver(() => measure.current());
    for (const element of [root.current, sizer.current, pill.current, panel.current]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [present]);
  const wide = Math.min(WIDE, size.room);

  /* Manners. Typing and dragging anywhere else on the page hold the pill back. */
  const lastBusy = useRef(0);
  const holding = useRef<"pointer" | "native" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const options = { capture: true, passive: true, signal: controller.signal };
    const outside = (event: Event) => !(event.target instanceof Node && root.current?.contains(event.target));
    let from = { x: 0, y: 0 };
    let dragged = false;
    const typing = (event: Event) => {
      if (outside(event) && event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) lastBusy.current = Date.now();
    };
    const release = () => {
      if (holding.current !== "pointer") return;
      holding.current = null;
      // A plain click is over at once. Only a real drag earns the quiet second after it.
      if (dragged) lastBusy.current = Date.now();
    };
    document.addEventListener("keydown", typing, options);
    document.addEventListener("input", typing, options);
    document.addEventListener("pointerdown", (event) => {
      if (!outside(event)) return;
      holding.current = "pointer";
      from = { x: event.clientX, y: event.clientY };
      dragged = false;
    }, options);
    document.addEventListener("pointermove", (event) => {
      if (holding.current === "pointer" && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 6) dragged = true;
    }, options);
    document.addEventListener("pointerup", release, options);
    document.addEventListener("pointercancel", release, options);
    document.addEventListener("dragstart", () => (holding.current = "native"), options);
    document.addEventListener("dragend", () => {
      holding.current = null;
      lastBusy.current = Date.now();
    }, options);
    return () => controller.abort();
  }, []);

  // A choice or an error opens the pill once, as soon as the person is idle. It never takes the focus,
  // and never swaps the content under someone who is already using the open pill.
  const attended = expanded && paused;
  useEffect(() => {
    if (!pendingCall || !pendingId || attended) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const left = holding.current ? IDLE : lastBusy.current + IDLE - Date.now();
      if (left > 0) timer = setTimeout(check, left);
      else latest.current.show(pendingId);
    };
    check();
    return () => clearTimeout(timer);
  }, [pendingCall, pendingId, attended]);

  // Forget settled calls, so the same task can ask or fail again.
  useEffect(() => {
    const current = JSON.parse(callList) as string[];
    setSeen((list) => (list.every((call) => current.includes(call)) ? list : list.filter((call) => current.includes(call))));
  }, [callList]);

  // The activity it was open for is gone.
  useEffect(() => {
    if (openId && !expanded) setOpenId(null);
  }, [openId, expanded]);
  useEffect(() => {
    if (present) return;
    setHovered(false);
    setFocused(false);
    setLift(0);
  }, [present]);

  // Good news and answered questions shrink by themselves. Errors and open choices never do.
  const canShrink = opened?.state === "success" || (opened?.state === "running" && Boolean(opened.chosen));
  useEffect(() => {
    if (!canShrink || paused) return;
    const timer = setTimeout(() => latest.current.show(null), SHRINK_AFTER);
    return () => clearTimeout(timer);
  }, [canShrink, paused, opened?.state]);
  const finishedId = !expanded && top?.state === "success" ? top.id : undefined;
  useEffect(() => {
    if (!finishedId || paused) return;
    const timer = setTimeout(() => latest.current.onDone?.(finishedId), SHRINK_AFTER);
    return () => clearTimeout(timer);
  }, [finishedId, paused]);

  // Backing out never answers and never cancels.
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const inside = root.current?.contains(document.activeElement);
      if (!inside && document.activeElement?.closest("dialog, [popover]")) return;
      if (inside) {
        event.preventDefault();
        pill.current?.focus({ preventScroll: true });
      }
      latest.current.show(null);
    };
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) latest.current.show(null);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [expanded]);

  // When a focused control disappears because the task moved on, the pill keeps the person's place.
  const lastFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!lastFocus.current || lastFocus.current.isConnected) return;
    lastFocus.current = null;
    if (document.activeElement === document.body) pill.current?.focus({ preventScroll: true });
  });

  /** Most controls vanish once used, so the focus goes to the pill first. */
  const act = (work: () => void) => () => {
    pill.current?.focus({ preventScroll: true });
    work();
  };

  const swipe = useRef<{ from: number; moved: boolean } | null>(null);
  const swiped = useRef(false);
  const endSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const distance = swipe.current?.moved ? event.clientY - swipe.current.from : 0;
    swipe.current = null;
    setLift(0);
    if (event.type === "pointerup" && distance <= -SWIPE && expanded) show(null);
  };

  return (
    <div ref={root} data-slot="status-island" className={cn("pointer-events-none fixed inset-x-4 top-4 z-40 flex justify-center", className)}>
      {/* Always mounted: a live region that arrives together with its text is often not read. */}
      <p role="status" className="sr-only">
        {top && announcement(top)}
      </p>
      <p role="alert" className="sr-only">
        {top?.state === "error" && `${top.label} failed. ${top.detail}`}
      </p>

      {item && (
        <div
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={(event) => {
            lastFocus.current = event.target;
            setFocused(event.target.matches(":focus-visible"));
          }}
          onBlur={(event) => {
            if (event.currentTarget.contains(event.relatedTarget)) return;
            lastFocus.current = null;
            setFocused(false);
          }}
          onPointerDown={(event) => {
            swiped.current = false;
            swipe.current = { from: event.clientY, moved: false };
          }}
          onPointerMove={(event) => {
            if (!swipe.current) return;
            if (event.buttons === 0) return endSwipe(event);
            const distance = event.clientY - swipe.current.from;
            if (!swipe.current.moved) {
              if (Math.abs(distance) < 6) return;
              swipe.current.moved = true;
              swiped.current = true;
              event.currentTarget.setPointerCapture(event.pointerId);
            }
            setLift(Math.max(-40, Math.min(0, distance)));
          }}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
          onClickCapture={(event) => {
            // The click that ends a swipe is not a tap. Keyboard clicks have no detail and always pass.
            if (swiped.current && event.detail > 0) event.stopPropagation();
          }}
          style={{
            width: size.room ? (expanded ? wide : Math.min(size.compact + 2, size.room)) : undefined,
            height: size.header ? size.header + 2 + (expanded ? size.panel : 0) : undefined,
            translate: lift ? `0 ${lift}px` : undefined,
          }}
          className={cn(
            "pointer-events-auto relative touch-pan-x overflow-hidden rounded-[22px] border border-border bg-popover text-[13px] text-popover-foreground tabular-nums shadow-pop select-none",
            "ease-[var(--ease-out-quint)] motion-reduce:transition-none starting:-translate-y-2 starting:opacity-0",
            lift ? "transition-none" : "transition-[width,height,translate,opacity]",
            expanded ? "duration-240" : "duration-200",
          )}
        >
          {/* Never seen. It tells the shell how wide the closed pill wants to be. */}
          <div ref={sizer} aria-hidden className={cn(row, "invisible absolute top-0 left-0 h-10.5 w-max max-w-59")}>
            {top && <Row item={top} more={items.length - 1} />}
          </div>

          <button
            ref={pill}
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            aria-label={nameOf(item, others.length)}
            onClick={() => show(expanded ? null : item.id)}
            style={{ width: expanded && wide ? wide - 2 : undefined }}
            className={cn(row, "min-h-10.5 w-full rounded-[21px] focus-visible:-outline-offset-2")}
          >
            {/* Open, the others are listed below, so the count would only repeat them. */}
            <Row item={item} more={expanded ? 0 : others.length} wrap={expanded} />
          </button>

          <div
            ref={panel}
            id={panelId}
            style={{ width: wide ? wide - 2 : undefined }}
            className={cn(
              "px-3.5 pt-0.5 pb-3.5 transition-[opacity,display] duration-200 ease-[var(--ease-out-quint)] transition-discrete motion-reduce:transition-none",
              expanded ? "block opacity-100 starting:opacity-0" : "hidden opacity-0",
            )}
          >
            {item.state === "choice" && <p className="text-sm font-medium text-pretty wrap-anywhere">{item.question}</p>}
            {item.detail && <p className={cn("text-pretty wrap-anywhere text-muted-foreground", item.state === "choice" && "mt-0.5")}>{item.detail}</p>}

            {item.state === "running" && (
              <div
                role="progressbar"
                aria-label={item.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={item.progress === undefined ? undefined : Math.round(item.progress)}
                className="mt-3 h-1 overflow-hidden rounded-full bg-input"
              >
                <div
                  style={{ transform: `scaleX(${Math.min(100, Math.max(0, item.progress ?? 0)) / 100})` }}
                  className="h-full origin-left bg-foreground transition-transform duration-240 ease-[var(--ease-out-quint)] motion-reduce:transition-none"
                />
              </div>
            )}

            {item.state === "choice" && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {item.answers.map((answer, index) => (
                  <button key={answer.id} type="button" onClick={act(() => onAnswer?.(item.id, answer.id))} className={index === 0 ? strong : quiet}>
                    {answer.label}
                  </button>
                ))}
              </div>
            )}

            {item.state === "running" && item.chosen && (
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="min-w-0 wrap-anywhere">
                  <span className="text-muted-foreground">You chose </span>
                  <span className="font-medium">{item.chosen}</span>
                </p>
                {onUndo && (
                  <button type="button" onClick={act(() => onUndo(item.id))} className={cn(quiet, "shrink-0")}>
                    Undo
                  </button>
                )}
              </div>
            )}

            {item.state === "running" && !item.chosen && onCancel && (
              <button type="button" onClick={act(() => onCancel(item.id))} className={cn(quiet, "mt-4 w-full")}>
                Cancel
              </button>
            )}

            {item.state === "error" && (onRetry || onCancel) && (
              <div className="mt-3 flex gap-2">
                {onRetry && (
                  <button type="button" onClick={act(() => onRetry(item.id))} className={cn(strong, "flex-1")}>
                    Try again
                  </button>
                )}
                {onCancel && (
                  <button type="button" onClick={act(() => onCancel(item.id))} className={cn(quiet, "flex-1")}>
                    Cancel
                  </button>
                )}
              </div>
            )}

            {item.state === "success" && onDone && (
              <button type="button" onClick={act(() => onDone(item.id))} className={cn(quiet, "mt-3 w-full")}>
                Dismiss
              </button>
            )}

            {others.length > 0 && (
              <ul aria-label="Also in progress" className="mt-4 -mb-2 border-t border-border pt-2">
                {others.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      aria-label={`Show ${nameOf(entry)}`}
                      onClick={act(() => show(entry.id))}
                      className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-accent"
                    >
                      <Row item={entry} more={0} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
