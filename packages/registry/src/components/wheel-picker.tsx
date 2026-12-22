"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type WheelOption = {
  value: string;
  /** One line on the wheel. Long text is cut there and shown in full below. */
  label: string;
  /** Stays visible, but the wheel never rests on it. */
  disabled?: boolean;
};

export type WheelPickerProps = {
  label: string;
  /** In order, so people can guess the rows they cannot see. About 8 to 100 works best. */
  options: readonly WheelOption[];
  value: string;
  /**
   * Called once the wheel rests, never for the rows it passes. Also called with
   * the first free row when `value` is not on the wheel, so the two never disagree.
   */
  onValueChange: (value: string) => void;
  /** True from the first movement until the wheel rests. Hold your submit button meanwhile. */
  onMovingChange?: (moving: boolean) => void;
  /** Rows in view. Use 3 where height is tight. */
  rows?: 3 | 5;
  disabled?: boolean;
  loading?: boolean;
  /** Shown below the wheel. The selection stays. */
  error?: string;
  emptyText?: string;
  className?: string;
};

const ROW = 44;
const PAGE = 5;
const GLIDE_MS = 240;
const SETTLE_MS = 120;
const TYPING_MS = 500;

/** "£40" reads as "40" and "08" as "8", because that is what people type. */
const plain = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^0+(?=\d)/, "");

function amount(text: string) {
  const found = text.replace(/,(?=\d{3}\b)/g, "").replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  return found ? Number(found[0]) : null;
}

/** The free row closest to `from`, or -1 when there is none. */
function nearestFree(options: readonly WheelOption[], from: number) {
  let best = -1;
  options.forEach((option, index) => {
    if (!option.disabled && (best === -1 || Math.abs(index - from) < Math.abs(best - from))) best = index;
  });
  return best;
}

/** Finds the row for typed text. `rounded` means the wheel had to pick a neighbour. */
function findTyped(options: readonly WheelOption[], text: string): { index: number; rounded: boolean } {
  const typed = plain(text);
  const search = (test: (label: string) => boolean) => options.findIndex((option) => !option.disabled && test(plain(option.label)));
  if (!typed) return { index: -1, rounded: false };
  const exact = search((label) => label === typed);
  if (exact !== -1) return { index: exact, rounded: false };

  const wanted = amount(text);
  const amounts = options.map((option) => amount(option.label));
  if (wanted !== null && amounts.every((entry) => entry !== null)) {
    let best = -1;
    amounts.forEach((entry, index) => {
      if (!options[index]!.disabled && (best === -1 || Math.abs(entry! - wanted) < Math.abs(amounts[best]! - wanted))) best = index;
    });
    return { index: best, rounded: amounts[best] !== wanted };
  }
  const start = search((label) => label.startsWith(typed));
  return { index: start !== -1 ? start : search((label) => label.includes(typed)), rounded: false };
}

type WheelProps = Pick<WheelPickerProps, "options" | "value" | "onValueChange" | "onMovingChange" | "disabled"> & {
  id: string;
  messageId: string;
  rows: number;
  index: number;
  invalid: boolean;
  onNote: (note: string | null) => void;
};

function Wheel({ id, messageId, options, value, index, rows, disabled = false, invalid, onValueChange, onMovingChange, onNote }: WheelProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [near, setNear] = useState(index);
  const [moving, setMoving] = useState(false);
  /** Text being typed into the centre row. Null when nobody is typing. */
  const [draft, setDraft] = useState<string | null>(null);

  // Frames and timers outlive a render, so they read the props from here.
  const latest = useRef({ options, value, onValueChange, onMovingChange });
  useLayoutEffect(() => {
    latest.current = { options, value, onValueChange, onMovingChange };
  });
  /** The row the wheel rests on or is heading for. */
  const target = useRef(index);
  const busy = useRef(false);
  const rolling = useRef(false);
  const touching = useRef(false);
  const drag = useRef<{ y: number; top: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const frame = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const typed = useRef({ text: "", at: 0 });

  function mark(next: boolean) {
    if (busy.current === next) return;
    busy.current = next;
    setMoving(next);
    latest.current.onMovingChange?.(next);
  }

  function stop() {
    cancelAnimationFrame(frame.current);
    clearTimeout(settleTimer.current);
    rolling.current = false;
    if (scroller.current) scroller.current.style.scrollSnapType = "";
  }

  function land(at: number) {
    stop();
    target.current = at;
    mark(false);
    const option = latest.current.options[at];
    if (option && option.value !== latest.current.value) latest.current.onValueChange(option.value);
  }

  function roll(to: number) {
    const box = scroller.current;
    if (!box || to < 0) return;
    onNote(null);
    if (!busy.current && to === target.current) return;
    stop();
    target.current = to;
    mark(true);
    const from = box.scrollTop;
    const goal = to * ROW;
    if (from === goal || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      box.scrollTop = goal;
      return land(to);
    }
    // Snapping would pull every frame of the glide back to a row.
    rolling.current = true;
    box.style.scrollSnapType = "none";
    const started = performance.now();
    const tick = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - started) / GLIDE_MS));
      box.scrollTop = from + (goal - from) * (1 - (1 - progress) ** 5);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
      else land(to);
    };
    frame.current = requestAnimationFrame(tick);
  }

  /** Native scrolling has gone quiet. Rest here, or roll the last bit to a free row. */
  function arrive() {
    const box = scroller.current;
    if (!box || touching.current || drag.current?.moved) return;
    const at = nearestFree(latest.current.options, Math.round(box.scrollTop / ROW));
    if (Math.abs(box.scrollTop - at * ROW) < 2) land(at);
    else roll(at);
  }

  function waitForRest() {
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(arrive, SETTLE_MS);
  }

  /** A finger or a scroll wheel takes over from a glide. */
  function interrupt() {
    if (!rolling.current) return;
    stop();
    waitForRest();
  }

  function onScroll() {
    const box = scroller.current!;
    const at = Math.max(0, Math.min(options.length - 1, Math.round(box.scrollTop / ROW)));
    setNear(at);
    if (rolling.current || drag.current?.moved) return;
    if (!busy.current) {
      // The last scroll event of a glide arrives after the wheel has landed.
      if (Math.abs(box.scrollTop - target.current * ROW) < 2) return;
      setDraft(null);
      onNote(null);
      mark(true);
    }
    target.current = at;
    waitForRest();
  }

  // Also runs when a closed dialog opens: a hidden box forgets where it was scrolled to.
  useLayoutEffect(() => {
    const box = scroller.current!;
    const place = () => {
      if (!busy.current) box.scrollTop = target.current * ROW;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // The parent owns the value. If it changes it, or refuses ours, the wheel follows.
  useEffect(() => {
    if (!moving && target.current !== index) roll(index);
  }, [index, moving]);

  useEffect(
    () => () => {
      // Loading or an empty list can take the wheel away halfway. Nobody should wait for it.
      stop();
      onNote(null);
      if (busy.current) latest.current.onMovingChange?.(false);
      busy.current = false;
    },
    [],
  );

  function step(by: number) {
    const direction = Math.sign(by);
    const want = Math.max(0, Math.min(options.length - 1, target.current + by));
    for (const way of [direction, -direction]) {
      for (let at = want; at >= 0 && at < options.length; at += way) if (!options[at]!.disabled) return roll(at);
    }
  }

  function startTyping() {
    // Phones only bring up the keyboard for a fresh focus inside the tap itself.
    input.current?.blur();
    flushSync(() => setDraft(options[target.current]?.label ?? ""));
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }

  function finishTyping() {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (!text || text === options[index]?.label) return;
    const found = findTyped(options, text);
    if (found.index === -1) return onNote(`Nothing matches ${text}.`);
    roll(found.index);
    if (found.rounded) onNote(`${text} is not available. Set to ${options[found.index]!.label}.`);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (draft !== null) {
      if (event.key === "Enter") finishTyping();
      else if (event.key === "Escape") setDraft(null);
      else return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === "ArrowDown") step(1);
    else if (event.key === "ArrowUp") step(-1);
    else if (event.key === "PageDown") step(PAGE);
    else if (event.key === "PageUp") step(-PAGE);
    else if (event.key === "Home") step(-options.length);
    else if (event.key === "End") step(options.length);
    else if (event.key === "Enter") {
      if (!busy.current) startTyping();
    } else if (event.key === "Escape" && busy.current) {
      roll(index);
      event.stopPropagation();
    } else if (event.key.length === 1) {
      const now = performance.now();
      const text = (now - typed.current.at < TYPING_MS ? typed.current.text : "") + event.key;
      typed.current = { text, at: now };
      const wanted = plain(text);
      const exact = options.findIndex((option) => !option.disabled && plain(option.label) === wanted);
      if (wanted) roll(exact !== -1 ? exact : options.findIndex((option) => !option.disabled && plain(option.label).startsWith(wanted)));
    } else return;
    event.preventDefault();
  }

  function onRowClick(at: number) {
    if (disabled || dragged.current || options[at]!.disabled) return;
    setDraft(null);
    if (!busy.current && at === target.current) startTyping();
    else roll(at);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    dragged.current = false;
    if (disabled || event.pointerType !== "mouse" || event.button !== 0) return;
    input.current?.focus({ preventScroll: true });
    drag.current = { y: event.clientY, top: event.currentTarget.scrollTop, moved: false };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const held = drag.current;
    if (!held) return;
    if (!held.moved) {
      if (event.buttons === 0) drag.current = null;
      if (event.buttons === 0 || Math.abs(event.clientY - held.y) < 4) return;
      stop();
      held.moved = true;
      held.top = event.currentTarget.scrollTop;
      held.y = event.clientY;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.style.scrollSnapType = "none";
      setDraft(null);
      onNote(null);
      mark(true);
    }
    event.currentTarget.scrollTop = held.top + held.y - event.clientY;
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    const held = drag.current;
    drag.current = null;
    if (held?.moved) roll(nearestFree(options, Math.round(event.currentTarget.scrollTop / ROW)));
  }

  function onTouchEnd() {
    touching.current = false;
    if (busy.current && !rolling.current) waitForRest();
  }

  const label = options[index]?.label ?? "";
  const typing = draft !== null;
  const band = { top: ((rows - 1) / 2) * ROW, height: ROW };

  return (
    <>
      <div aria-hidden className="absolute inset-x-1.5 rounded-md bg-accent" style={band} />
      {/* The field below speaks for the wheel, so the rows are for eyes and pointers only. */}
      <div
        ref={scroller}
        aria-hidden
        tabIndex={-1}
        onScroll={onScroll}
        onWheel={interrupt}
        onTouchStart={() => {
          touching.current = true;
          interrupt();
        }}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onMouseDown={(event) => event.preventDefault()}
        className={cn("relative snap-y snap-mandatory overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", disabled ? "overflow-y-hidden" : "overflow-y-auto")}
        style={{ height: rows * ROW }}
      >
        <div style={{ paddingBlock: band.top }}>
          {options.map((option, at) => {
            const away = Math.abs(at - near);
            return (
              <button
                key={option.value}
                type="button"
                tabIndex={-1}
                aria-disabled={option.disabled || undefined}
                onClick={() => onRowClick(at)}
                style={{ height: ROW }}
                className={cn("flex w-full items-center justify-center px-3.5 select-none", option.disabled ? "cursor-default" : "snap-center")}
              >
                <span
                  className={cn(
                    "min-w-0 truncate transition-[scale,color] duration-150 ease-[var(--ease-out-quint)]",
                    away === 0 ? "text-foreground" : "text-muted-foreground",
                    away === 1 && "scale-[0.86]",
                    away > 1 && "scale-[0.78]",
                    option.disabled && "line-through opacity-60",
                  )}
                >
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <input
        ref={input}
        id={id}
        role="spinbutton"
        type="text"
        inputMode={!typing ? "none" : options.every((option) => amount(option.label) !== null) ? "decimal" : "text"}
        enterKeyHint="done"
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        disabled={disabled}
        value={draft ?? label}
        aria-valuemin={1}
        aria-valuemax={options.length}
        aria-valuenow={index + 1}
        aria-valuetext={label}
        aria-invalid={invalid || undefined}
        aria-describedby={messageId}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={finishTyping}
        className={cn(
          "absolute inset-x-1.5 rounded-md px-2 text-center -outline-offset-2",
          typing ? "bg-card text-foreground" : "pointer-events-none bg-transparent text-transparent caret-transparent selection:bg-transparent selection:text-transparent",
        )}
        style={band}
      />
    </>
  );
}

/**
 * One value from an ordered list, on a wheel that snaps. Scroll it, drag it, tap
 * a row or use the arrow keys. Tap the centre row, or press Enter, to type.
 */
export function WheelPicker({ label, options, value, onValueChange, onMovingChange, rows = 5, disabled, loading, error, emptyText = "Nothing available", className }: WheelPickerProps) {
  const id = useId();
  const [note, setNote] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const chosen = options.findIndex((option) => !option.disabled && option.value === value);
  const index = chosen !== -1 ? chosen : options.findIndex((option) => !option.disabled);
  const current = loading ? undefined : options[index];
  const fallback = chosen === -1 ? current?.value : undefined;
  const live = current !== undefined && options.length > 1;

  useEffect(() => {
    if (fallback !== undefined) onValueChange(fallback);
  }, [fallback, value]);

  return (
    <div data-slot="wheel-picker" className={cn("min-w-0 text-[13px] tabular-nums", className)}>
      <label htmlFor={live ? `${id}-field` : undefined} className="block truncate font-medium">
        {label}
      </label>
      <div
        aria-busy={loading || undefined}
        className={cn("relative mt-1.5 overflow-hidden rounded-lg border bg-card text-[19px] font-medium", error ? "border-destructive" : "border-border", disabled && "opacity-50")}
      >
        {live ? (
          <Wheel
            id={`${id}-field`}
            messageId={`${id}-message`}
            options={options}
            value={value}
            index={index}
            rows={rows}
            disabled={disabled}
            invalid={Boolean(error)}
            onValueChange={onValueChange}
            onMovingChange={(next) => {
              setMoving(next);
              onMovingChange?.(next);
            }}
            onNote={setNote}
          />
        ) : (
          <div className="grid content-center" style={{ height: rows * ROW }}>
            {loading ? (
              <>
                <span className="sr-only">Loading</span>
                {Array.from({ length: rows }, (_, row) => (
                  <span key={row} aria-hidden className="grid place-items-center" style={{ height: ROW }}>
                    <span className="h-3 w-12 animate-pulse rounded-sm bg-muted motion-reduce:animate-none" />
                  </span>
                ))}
              </>
            ) : current ? (
              <p className="mx-1.5 truncate rounded-md bg-accent px-2 text-center" style={{ lineHeight: `${ROW}px` }}>
                {current.label}
              </p>
            ) : (
              <p className="px-3 text-center text-[13px] font-normal text-pretty text-muted-foreground">{emptyText}</p>
            )}
          </div>
        )}
      </div>
      <div id={`${id}-message`} className="mt-1.5 min-h-8 text-xs leading-4 text-balance break-words">
        {error ? (
          <p role="alert" className="flex items-start gap-1 text-destructive">
            <WarningCircleIcon aria-hidden weight="fill" className="mt-px size-3.5 shrink-0" />
            <span className="min-w-0">{error}</span>
          </p>
        ) : (
          <>
            <p role="status">{live && note}</p>
            {current && !(live && note) && (
              <p aria-hidden className={cn("text-muted-foreground transition-opacity duration-150", moving && "opacity-50")}>
                Set to {current.label}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
