"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

/** One number, null while empty, or one number for each selected item. */
export type ScrubValue = number | null | readonly number[];

export type ScrubFieldProps<Value extends ScrubValue> = {
  label: string;
  value: Value;
  /** Runs on every change, so the result can follow the drag. */
  onValueChange: (value: Value) => void;
  /** Runs once for each drag or edit. Write your undo step here. */
  onValueCommit?: (value: Value, before: Value) => void;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  /** With Shift held. Ten steps when left out. */
  coarseStep?: number;
  /** With Alt held. A tenth of a step when left out. Also decides how many decimals are kept. */
  fineStep?: number;
  /** Where dragging starts while the field is empty. */
  startFrom?: number;
  disabled?: boolean;
  readOnly?: boolean;
  loading?: boolean;
  className?: string;
};

/** Pixels before a press becomes a drag, and pixels for each step after that. */
const THRESHOLD = 3;
const PIXELS = 2;
const LARGEST = 1e12;

type Grip = { pointer: number; x: number; carry: number; offset: number; from: readonly number[]; moving: boolean };
type Answer = { items: number[]; limit: "min" | "max" | null } | { reason: string };

const toList = (value: ScrubValue): readonly number[] => (value === null ? [] : typeof value === "number" ? [value] : value);
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((item, index) => item === b[index]);

function decimals(value: number) {
  const [digits = "", power = "0"] = String(value).split("e");
  return Math.max(0, (digits.split(".")[1]?.length ?? 0) - Number(power));
}

/** "24" when all agree, "12 to 40" when they differ. */
function describe(items: readonly number[]) {
  const low = Math.min(...items);
  const high = Math.max(...items);
  return low === high ? String(low) : `${low} to ${high}`;
}

/**
 * Works out a typed sum: numbers, + - * / and brackets, never run as code.
 * A sum that opens with + * or / continues from the current number, and the
 * word "mixed" stands for it. Throws an Error with a readable reason.
 */
function readSum(text: string, current: number | null): number {
  const tokens: string[] = text.match(/\d+(?:\.\d*)?|\.\d+|\S/g) ?? [];
  if (current !== null && /^[+*/]/.test(tokens[0] ?? "")) tokens.unshift("@");
  let at = 0;

  function factor(): number {
    const token = tokens[at++];
    if (token === undefined) throw new Error("The sum is not finished");
    if (token === "-") return -factor();
    if (token === "+") return factor();
    if (token === "(") {
      const inner = sum();
      if (tokens[at++] !== ")") throw new Error("A bracket is not closed");
      return inner;
    }
    if (token === "@" && current !== null) return current;
    if (/\d/.test(token)) return Number(token);
    throw new Error(token === "@" ? "There is no number to start from" : `Cannot read "${token}"`);
  }

  function product(): number {
    let result = factor();
    while (tokens[at] === "*" || tokens[at] === "/") {
      const sign = tokens[at++];
      const next = factor();
      if (sign === "/" && next === 0) throw new Error("Cannot divide by zero");
      result = sign === "*" ? result * next : result / next;
    }
    return result;
  }

  function sum(): number {
    let result = product();
    while (tokens[at] === "+" || tokens[at] === "-") {
      const sign = tokens[at++];
      const next = product();
      result = sign === "+" ? result + next : result - next;
    }
    return result;
  }

  const result = sum();
  if (at < tokens.length) throw new Error(`Cannot read "${tokens[at]}"`);
  if (!Number.isFinite(result) || Math.abs(result) > LARGEST) throw new Error("That number is too large");
  return result;
}

export function ScrubField<Value extends ScrubValue>({
  label,
  value,
  onValueChange,
  onValueCommit,
  unit = "",
  min = -Infinity,
  max = Infinity,
  step = 1,
  coarseStep = step * 10,
  fineStep,
  startFrom = 0,
  disabled = false,
  readOnly = false,
  loading = false,
  className,
}: ScrubFieldProps<Value>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  // Several moves can arrive before the parent renders, so the newest value is kept here as well.
  const live = useRef(value);
  live.current = value;
  /** The value before the first unsaved change. Null while there is nothing to save or undo. */
  const begun = useRef<{ value: Value } | null>(null);
  const grip = useRef<Grip | null>(null);
  const swallowClick = useRef(false);
  const reselect = useRef(false);

  const precision = Math.min(10, fineStep === undefined ? decimals(step) + 1 : Math.max(decimals(step), decimals(fineStep)));
  const round = (number: number) => Number(number.toFixed(precision)) + 0;
  const clamp = (number: number) => Math.min(max, Math.max(min, number));
  const settle = (number: number) => clamp(round(number));
  const fine = fineStep ?? round(step / 10);
  const locked = disabled || readOnly || loading;

  const items = toList(value);
  const mixed = items.some((item) => item !== items[0]);
  const shown = mixed ? "Mixed" : items.length ? String(items[0]) : "";
  // Letters stand apart from the number. Signs such as % sit against it.
  const spaced = /^[a-z]/i.test(unit);
  const suffix = spaced ? ` ${unit}` : unit;
  const spoken = items.length ? `${mixed ? "Mixed, " : ""}${describe(items)}${suffix}` : "Empty";

  function work(text: string): Answer {
    const plain = text.toLowerCase().replaceAll("mixed", "@").replaceAll("\u00d7", "*").replaceAll("\u00f7", "/").replaceAll("\u2212", "-");
    const bare = unit ? plain.replaceAll(unit.toLowerCase(), " ") : plain;
    const current = toList(live.current);
    try {
      const results = (current.length ? current : [null]).map((item) => round(readSum(bare, item)));
      return { items: results.map(clamp), limit: results.some((item) => item > max) ? "max" : results.some((item) => item < min) ? "min" : null };
    } catch (problem) {
      return { reason: (problem as Error).message };
    }
  }

  function emit(next: readonly number[]) {
    const current: ScrubValue = live.current;
    if (same(toList(current), next)) return;
    begun.current ??= { value: live.current };
    const shaped: ScrubValue = typeof current === "object" && current !== null ? [...next] : next[0]!;
    live.current = shaped as Value;
    onValueChange(live.current);
  }

  function commit() {
    const before = begun.current;
    begun.current = null;
    if (before && !same(toList(before.value), toList(live.current))) onValueCommit?.(live.current, before.value);
  }

  function restore() {
    const before = begun.current;
    begun.current = null;
    if (!before) return;
    live.current = before.value;
    onValueChange(before.value);
  }

  function clearText() {
    setDraft(null);
    setError(null);
  }

  /** Saves what was typed. False when it cannot be read; the text then stays as it is. */
  function submit() {
    if (draft?.trim()) {
      const answer = work(draft);
      if ("reason" in answer) {
        setError(answer.reason);
        return false;
      }
      emit(answer.items);
    }
    clearText();
    commit();
    return true;
  }

  function selectAll() {
    input.current?.select();
    reselect.current = true;
  }

  // The text changes after a key was handled, which drops the selection. Put it back.
  useLayoutEffect(() => {
    if (!reselect.current) return;
    reselect.current = false;
    if (document.activeElement === input.current) input.current?.select();
  });

  function nudge(amount: number) {
    let from = toList(live.current);
    if (draft?.trim()) {
      const answer = work(draft);
      if ("reason" in answer) return setError(answer.reason);
      from = answer.items;
    }
    clearText();
    emit((from.length ? from : [startFrom]).map((item) => settle(item + amount)));
    selectAll();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (locked || event.nativeEvent.isComposing) return;
    const direction = event.key === "ArrowUp" || event.key === "PageUp" ? 1 : event.key === "ArrowDown" || event.key === "PageDown" ? -1 : 0;
    if (direction) {
      event.preventDefault();
      nudge(direction * (event.key.startsWith("Page") ? coarseStep : event.altKey ? fine : event.shiftKey ? coarseStep : step));
    } else if (event.key === "Enter") {
      // With nothing to save, Enter still submits the form around the field.
      if (draft === null && !begun.current) return;
      event.preventDefault();
      if (submit()) selectAll();
    } else if (event.key === "Escape") {
      // With nothing to undo, Escape belongs to the dialog around the field.
      if (draft === null && !begun.current) return;
      event.preventDefault();
      event.stopPropagation();
      clearText();
      restore();
      selectAll();
    }
  }

  function onPointerDown(event: PointerEvent<HTMLLabelElement>) {
    if (grip.current) return;
    swallowClick.current = false;
    if (locked || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { pointer: event.pointerId, x: event.clientX, carry: 0, offset: 0, from: [], moving: false };
  }

  function onPointerMove(event: PointerEvent<HTMLLabelElement>) {
    const held = grip.current;
    if (!held || event.pointerId !== held.pointer) return;
    if (!held.moving) {
      const moved = event.clientX - held.x;
      if (Math.abs(moved) < THRESHOLD) return;
      // Leaving the text field saves what was typed, so the drag starts from that.
      input.current?.blur();
      clearText();
      const current = toList(live.current);
      held.from = current.length ? current : [startFrom];
      held.x += Math.sign(moved) * THRESHOLD;
      held.moving = true;
      swallowClick.current = true;
      setScrubbing(true);
    }
    // Only the newest pixels use the current step size, so changing keys halfway never jumps.
    const size = event.altKey ? fine : event.shiftKey ? coarseStep : step;
    const pixels = held.carry + event.clientX - held.x;
    const steps = Math.trunc(pixels / PIXELS);
    held.x = event.clientX;
    held.carry = pixels - steps * PIXELS;
    if (!steps) return;
    // The offset stops where the last item reaches its limit, so turning back answers at once.
    const lowest = min - Math.max(...held.from);
    const highest = max - Math.min(...held.from);
    held.offset = round(Math.min(highest, Math.max(lowest, held.offset + steps * size)));
    emit(held.from.map((item) => settle(item + held.offset)));
  }

  function release(keep: boolean) {
    const held = grip.current;
    grip.current = null;
    if (!held?.moving) return;
    setScrubbing(false);
    if (keep) commit();
    else restore();
  }

  const cancel = useRef(() => {});
  cancel.current = () => release(false);
  useEffect(() => {
    if (!scrubbing) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancel.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [scrubbing]);

  function onLabelClick(event: MouseEvent) {
    // The browser sends a click after a drag. It must not open the text field.
    if (swallowClick.current) event.preventDefault();
    swallowClick.current = false;
  }

  function onInputMouseDown(event: MouseEvent<HTMLInputElement>) {
    // The first click selects the number. The next one places the caret.
    if (disabled || draft !== null || document.activeElement === event.currentTarget) return;
    event.preventDefault();
    event.currentTarget.focus();
  }

  const answer = draft?.trim() && !error ? work(draft) : null;
  const ready = answer && "items" in answer ? answer : null;
  const result = ready && describe(ready.items);
  const resting = items.length === 0 ? null : items.every((item) => item >= max) ? "max" : items.every((item) => item <= min) ? "min" : null;
  const limit = ready ? ready.limit : resting;

  return (
    <div data-slot="scrub-field" className={cn("w-full min-w-0 text-[13px] tabular-nums", className)}>
      <div
        aria-busy={loading || undefined}
        className={cn(
          "group/field flex h-11 items-stretch overflow-hidden rounded-lg border border-input bg-card transition-colors duration-150 ease-[var(--ease-out-quint)] sm:h-8 pointer-coarse:h-11",
          "focus-within:border-ring focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-ring",
          scrubbing && "border-brand",
          error && "border-destructive",
          readOnly && "border-border bg-muted",
          disabled && "border-border opacity-50",
        )}
      >
        <label
          htmlFor={id}
          title={label}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => release(true)}
          onPointerCancel={() => release(false)}
          onLostPointerCapture={(event) => event.target === event.currentTarget && release(true)}
          onClick={onLabelClick}
          className={cn(
            "flex max-w-[58%] min-w-[42%] shrink-0 touch-pan-y items-center gap-1.5 pl-2.5 text-muted-foreground transition-colors duration-150 select-none",
            !locked && "cursor-ew-resize hover:bg-accent hover:text-foreground",
            scrubbing && "bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand",
          )}
        >
          <span id={`${id}-label`} className="min-w-0 flex-1 truncate">
            {label}
          </span>
          {limit && !locked && (
            <span aria-hidden className={cn("hidden shrink-0 text-xs font-medium text-foreground group-focus-within/field:inline", (scrubbing || ready) && "inline")}>
              {limit === "max" ? `Max ${max}` : `Min ${min}`}
            </span>
          )}
        </label>

        <input
          ref={input}
          id={id}
          type="text"
          role="spinbutton"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={80}
          placeholder={loading ? undefined : "-"}
          aria-labelledby={`${id}-label`}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          aria-valuenow={!loading && items.length && !mixed ? items[0] : undefined}
          aria-valuemin={Number.isFinite(min) ? min : undefined}
          aria-valuemax={Number.isFinite(max) ? max : undefined}
          aria-valuetext={loading ? "Loading" : spoken}
          disabled={disabled || loading}
          readOnly={readOnly}
          value={loading ? "" : (draft ?? shown)}
          onChange={(event) => {
            reselect.current = false;
            setDraft(event.target.value);
            setError(null);
          }}
          onMouseDown={onInputMouseDown}
          onFocus={(event) => draft === null && event.currentTarget.select()}
          onBlur={() => !submit() && commit()}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent pl-2 text-right text-base text-ellipsis outline-none placeholder:text-muted-foreground focus-visible:outline-none sm:text-[13px]"
        />

        {loading && <span aria-hidden className="h-2.5 w-10 shrink-0 animate-pulse self-center rounded-sm bg-muted motion-reduce:animate-none" />}

        {/* Always there, so a screen reader hears the answer when it appears. */}
        <output htmlFor={id} className="flex max-w-[45%] shrink-0 items-center text-muted-foreground">
          {result !== null && result !== draft?.trim() && (
            <span className="truncate pl-1.5 transition-opacity duration-150 ease-[var(--ease-out-quint)] starting:opacity-0">
              = {result}
              {ready?.limit && <span className="sr-only">, the {ready.limit === "max" ? "highest" : "lowest"} allowed</span>}
            </span>
          )}
        </output>
        {mixed && draft === null && !loading && (
          <span aria-hidden className="max-w-[45%] shrink-0 self-center truncate pl-1.5 text-muted-foreground">
            {describe(items)}
          </span>
        )}
        <span aria-hidden className={cn("shrink-0 self-center pr-2.5 text-muted-foreground", spaced ? "pl-1" : "pl-px")}>
          {unit}
        </span>
      </div>

      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-pretty text-destructive">
          <WarningCircleIcon aria-hidden weight="fill" className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0 break-words">
            {error}. {items.length ? `Still ${describe(items)}${suffix}.` : "Still empty."}
          </span>
        </p>
      )}
    </div>
  );
}
