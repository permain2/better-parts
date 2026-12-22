"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CheckIcon, CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

/** Both ends are included. Null means no limit on that side. */
export type PriceRange = { min: number | null; max: number | null };

export type PriceHistogramProps = {
  /** The price of every item the range filters. Bars, count and offers all come from this list. */
  prices: number[];
  /** The range that is applied now. */
  value: PriceRange;
  onApply: (range: PriceRange) => void;
  /** Keep passing the old prices while new ones load, so the old count stays on screen. */
  status?: "ready" | "loading" | "error";
  onRetry?: () => void;
  title?: string;
  noun?: { one: string; many: string };
  currency?: string;
  locale?: string;
  /** What one arrow key press is worth. Worked out from the prices when left out. */
  step?: number;
  /** Where the chart ends and "or more" begins. Worked out when a few prices sit far above the rest. */
  cap?: number;
  /** Height of the bars in pixels, best between 50 and 100. */
  height?: number;
  className?: string;
};

type Side = "min" | "max";
type Scale = { sorted: number[]; lo: number; top: number; step: number; edges: number[]; bars: number[]; capped: boolean };
type Offer = { side: Side; range: PriceRange; to: number | null; gain: number; cost: number };

export const anyPrice: PriceRange = { min: null, max: null };

/** Filter your list with this and it always agrees with the count on the button. */
export const isInPriceRange = (price: number, range: PriceRange) => (range.min === null || price >= range.min) && (range.max === null || price <= range.max);

const REACH = 22;
/** From the foot of the bars to the middle of the handles, so a handle never hides a bar. */
const RAIL = 16;
const MOST_BARS = 38;

const same = (a: PriceRange, b: PriceRange) => a.min === b.min && a.max === b.max;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const tidy = (value: number) => Math.round(value * 100) / 100;

/** How many sorted prices come before the given one. */
function before(sorted: number[], price: number, including: boolean) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < price || (including && sorted[middle] === price)) low = middle + 1;
    else high = middle;
  }
  return low;
}

const countIn = (sorted: number[], { min, max }: PriceRange) => Math.max(0, (max === null ? sorted.length : before(sorted, max, true)) - (min === null ? 0 : before(sorted, min, false)));

function easyStep(span: number) {
  const rough = span / 100;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([5, 2, 1].find((n) => n * power <= rough) ?? 1) * power;
  return Math.max(span >= 50 ? 1 : 0.01, tidy(step));
}

function barWidth(span: number, step: number) {
  for (let power = 1; ; power *= 10) {
    for (const n of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) {
      const steps = n * power;
      if (Number.isInteger(steps) && span / (steps * step) <= MOST_BARS) return steps * step;
    }
  }
}

function buildScale(prices: number[], wantedStep?: number, cap?: number): Scale {
  const sorted = prices.filter(Number.isFinite).sort((a, b) => a - b);
  const first = sorted[0] ?? 0;
  const last = sorted.at(-1) ?? 0;
  if (first === last) return { sorted, lo: first, top: last, step: 1, edges: [], bars: [], capped: false };

  // A few luxury prices would squeeze everything else into a corner, so the chart stops before them.
  const usual = sorted[Math.floor((sorted.length - 1) * 0.95)]!;
  const lonely = sorted.length >= 20 && usual > first && last - first > (usual - first) * 1.6;
  const end = cap !== undefined && cap > first ? Math.min(cap, last) : lonely ? usual : last;
  const step = wantedStep && wantedStep > 0 ? wantedStep : easyStep(end - first);
  const width = barWidth(end - first, step);
  const lo = tidy(Math.floor(first / width) * width);
  const top = tidy(Math.ceil(end / width) * width);
  const bars = Array.from({ length: Math.max(1, Math.round((top - lo) / width)) }, () => 0);
  for (const price of sorted) bars[clamp(Math.floor((price - lo) / width), 0, bars.length - 1)]! += 1;
  return { sorted, lo, top, step, bars, edges: Array.from({ length: bars.length + 1 }, (_, i) => tidy(lo + i * width)), capped: last > top };
}

/** The smallest move, up or down, that brings in enough results to be worth it. It stops on the edge of a bar. */
function findOffer({ sorted, edges, top, lo, capped }: Scale, range: PriceRange): Offer | null {
  const have = countIn(sorted, range);
  const want = have === 0 ? 1 : Math.max(3, Math.ceil(have * 0.1));
  const offers: Offer[] = [];
  const { min, max } = range;

  if (max !== null) {
    const rest = countIn(sorted, { min, max: null }) - have;
    if (rest > 0) {
      const edge = edges.find((to) => to > max && !(capped && to >= top) && countIn(sorted, { min, max: to }) - have >= Math.min(want, rest));
      const next = { min, max: edge === undefined || edge >= top ? null : edge };
      offers.push({ side: "max", range: next, to: edge ?? null, gain: countIn(sorted, next) - have, cost: edge === undefined ? Infinity : tidy(edge - max) });
    }
  }
  if (min !== null) {
    const rest = countIn(sorted, { min: null, max }) - have;
    const edge = rest > 0 ? edges.findLast((to) => to < min && countIn(sorted, { min: to, max }) - have >= Math.min(want, rest)) : undefined;
    if (edge !== undefined) {
      const next = { min: edge <= lo ? null : edge, max };
      offers.push({ side: "min", range: next, to: edge, gain: countIn(sorted, next) - have, cost: tidy(min - edge) });
    }
  }
  return offers.sort((a, b) => Number(a.gain < want) - Number(b.gain < want) || a.cost - b.cost || b.gain - a.gain)[0] ?? null;
}

/** Reads what a person typed, with or without the currency. Null when blank, NaN when it is not a price. */
function readPrice(text: string, locale: string) {
  if (!text.trim()) return null;
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.5).find((part) => part.type === "decimal")?.value ?? ".";
  const digits = text.match(/\d[\d\s.,'\u2019]*/)?.[0];
  if (!digits) return NaN;
  return Number([...digits].filter((char) => /\d/.test(char) || char === decimal).join("").replace(decimal, "."));
}

function Bars({ bars, tone, clip, still }: { bars: number[]; tone: string; clip?: string; still?: boolean }) {
  const peak = Math.max(...bars);
  return (
    <div className={cn("absolute inset-0 flex items-end gap-px", !still && "transition-[clip-path] duration-200 ease-[var(--ease-out-quint)]")} style={{ clipPath: clip }}>
      {bars.map((count, index) => (
        <span key={index} className={cn("min-w-0 flex-1 rounded-t-[2px]", tone)} style={{ height: count ? `max(2px, ${(count / peak) * 100}%)` : 0 }} />
      ))}
    </div>
  );
}

/**
 * A price range on top of the prices it filters. Moving a handle changes a
 * draft and its count; nothing is applied until the button is pressed. Under
 * the chart it offers the cheapest stretch that brings in more results.
 */
export function PriceHistogram({
  prices,
  value,
  onApply,
  status = "ready",
  onRetry,
  title = "Price",
  noun = { one: "result", many: "results" },
  currency = "USD",
  locale = "en-US",
  step: wantedStep,
  cap,
  height = 72,
  className,
}: PriceHistogramProps) {
  const id = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const minRef = useRef<HTMLInputElement>(null);
  const maxRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ side: Side | null; offset: number; startX: number; from: PriceRange; moved: boolean; tap: boolean } | null>(null);
  const [draft, setDraft] = useState(value);
  const [applied, setApplied] = useState(value);
  const [dragging, setDragging] = useState<Side | null>(null);
  const [edit, setEdit] = useState<{ side: Side; text: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [peek, setPeek] = useState(false);

  // The parent applied something else, so the draft starts again from there.
  if (!same(applied, value)) {
    setApplied(value);
    setDraft(value);
    setNote(null);
  }

  const scale = useMemo(() => buildScale(prices, wantedStep, cap), [prices, wantedStep, cap]);
  const { sorted, lo, top, step, bars, capped } = scale;
  const total = sorted.length;
  const count = countIn(sorted, draft);
  const offer = useMemo(() => findOffer(scale, draft), [scale, draft]);
  const loading = status === "loading";
  const idle = total === 0;
  const changed = !same(draft, value);

  const digits = Number.isInteger(step) ? 0 : 2;
  const money = new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  const number = new Intl.NumberFormat(locale);
  const items = (many: number) => `${number.format(many)} ${many === 1 ? noun.one : noun.many}`;

  const low = clamp(draft.min ?? lo, lo, top);
  const high = clamp(draft.max ?? top, lo, top);
  const percent = (price: number) => (top > lo ? ((clamp(price, lo, top) - lo) / (top - lo)) * 100 : 0);
  const clipTo = (from: number, to: number) => `inset(0 ${100 - percent(to)}% 0 ${percent(from)}%)`;
  const shown = {
    min: idle ? "" : money.format(draft.min ?? lo),
    max: idle ? "" : `${money.format(draft.max ?? top)}${draft.max === null && capped ? "+" : ""}`,
  };
  const words =
    draft.min !== null && draft.max !== null
      ? `between ${money.format(draft.min)} and ${money.format(draft.max)}`
      : draft.min !== null
        ? `from ${money.format(draft.min)}`
        : draft.max !== null
          ? `up to ${money.format(draft.max)}`
          : "at any price";

  // Screen readers hear the count once the handle has rested, not on every step.
  const summary = idle ? "" : `${items(count)} ${words}`;
  const [spoken, setSpoken] = useState(summary);
  useEffect(() => {
    const timer = setTimeout(() => setSpoken(summary), 400);
    return () => clearTimeout(timer);
  }, [summary]);

  function change(range: PriceRange) {
    setDraft(range);
    setNote(null);
  }

  /** Moves one handle. It stops at the other one, and the ends of the track mean no limit. */
  function move(side: Side, to: number) {
    if (side === "min") {
      const next = tidy(clamp(to, lo, high));
      change({ ...draft, min: next <= lo ? null : next });
    } else {
      const next = tidy(clamp(to, low, top));
      change({ ...draft, max: next >= top ? null : next });
    }
  }

  const focusHandle = (side: Side) => (side === "min" ? minRef : maxRef).current?.focus({ preventScroll: true });

  function priceAt(clientX: number) {
    const rect = trackRef.current!.getBoundingClientRect();
    return lo + Math.round((((clientX - rect.left) / rect.width) * (top - lo)) / step) * step;
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    const rect = trackRef.current!.getBoundingClientRect();
    const x = event.clientX;
    const lowX = rect.left + (percent(low) / 100) * rect.width;
    const highX = rect.left + (percent(high) / 100) * rect.width;
    const nearMin = Math.abs(x - lowX) < Math.abs(x - highX) || (low === high && x < lowX);
    const handleX = nearMin ? lowX : highX;
    const grabbed = Math.abs(x - handleX) <= REACH;
    // Two handles in one spot: the first movement says which one was meant.
    const side: Side | null = low === high && grabbed ? null : nearMin ? "min" : "max";
    // A finger may be about to scroll the page, so its tap counts when it lifts.
    const tap = event.pointerType === "touch" && !grabbed;
    drag.current = { side, offset: grabbed ? x - handleX : 0, startX: x, from: draft, moved: false, tap };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (side) focusHandle(side);
    if (side && !grabbed && !tap) move(side, priceAt(x));
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const held = drag.current;
    if (!held) return;
    const travelled = event.clientX - held.startX;
    if (!held.moved && Math.abs(travelled) < 3) return;
    const side = (held.side ??= travelled < 0 ? "min" : "max");
    if (!held.moved) {
      held.moved = true;
      focusHandle(side);
      setDragging(side);
    }
    move(side, priceAt(event.clientX - held.offset));
  }

  function endDrag(restore: boolean) {
    const held = drag.current;
    if (!held) return;
    if (restore) change(held.from);
    drag.current = null;
    setDragging(null);
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const held = drag.current;
    if (held?.tap && !held.moved && held.side) move(held.side, priceAt(event.clientX));
    endDrag(false);
  }

  function onHandleKey(event: KeyboardEvent, side: Side) {
    if (event.key === "Escape") {
      if (!drag.current && !changed) return;
      event.preventDefault();
      if (drag.current) endDrag(true);
      else change(value);
      return;
    }
    const at = side === "min" ? low : high;
    const to = {
      ArrowLeft: at - step,
      ArrowDown: at - step,
      ArrowRight: at + step,
      ArrowUp: at + step,
      PageDown: at - step * 10,
      PageUp: at + step * 10,
      Home: lo,
      End: top,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    move(side, to);
  }

  function commit() {
    if (!edit) return;
    const { side, text } = edit;
    setEdit(null);
    const typed = readPrice(text, locale);
    if (typed === null) return change({ ...draft, [side]: null });
    if (Number.isNaN(typed)) return setNote("Type the price in numbers.");
    const price = digits === 0 ? Math.round(typed) : tidy(typed);
    if (side === "min") {
      const stopped = draft.max !== null && price > draft.max;
      const next = stopped ? draft.max! : price;
      change({ ...draft, min: next <= sorted[0]! ? null : next });
      if (stopped) setNote(`The minimum stops at the maximum, ${money.format(next)}.`);
    } else {
      const stopped = draft.min !== null && price < draft.min;
      const next = stopped ? draft.min! : price;
      change({ ...draft, max: next >= sorted.at(-1)! ? null : next });
      if (stopped) setNote(`The maximum stops at the minimum, ${money.format(next)}.`);
    }
  }

  function take(next: Offer) {
    change(next.range);
    // The button goes away with the last offer. Leave the focus on the handle it moved.
    if (!findOffer(scale, next.range)) focusHandle(next.side);
  }

  const shell = cn("w-full min-w-0 rounded-xl border border-border bg-card p-4 text-[13px] tabular-nums", className);
  const header = (
    <div className="flex min-h-5 items-center justify-between gap-3">
      <h3 id={`${id}-title`} className="min-w-0 truncate font-medium">
        {title}
      </h3>
      {loading && (
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <CircleNotchIcon aria-hidden className="size-3.5 animate-spin" />
          {idle ? "Loading" : "Updating"}
        </span>
      )}
    </div>
  );
  const problem = status === "error" && (
    <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-x-3 rounded-lg bg-destructive-soft py-1 pr-1 pl-3">
      <span className="flex items-center gap-2 text-destructive">
        <WarningCircleIcon aria-hidden weight="fill" className="size-4 shrink-0" />
        Prices did not load. Your range is kept.
      </span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="h-10 rounded-md px-3 font-medium transition-colors hover:bg-card">
          Try again
        </button>
      )}
    </div>
  );

  if (total > 0 && bars.length === 0) {
    const price = new Intl.NumberFormat(locale, { style: "currency", currency }).format(lo).replace(/[.,]00(?!\d)/, "");
    return (
      <section data-slot="price-histogram" aria-labelledby={`${id}-title`} aria-busy={loading || undefined} className={shell}>
        {header}
        {problem}
        <p className="mt-1 text-xl font-medium tracking-[-0.02em] wrap-anywhere">{price}</p>
        <p className="mt-1 text-pretty text-muted-foreground">
          {total === 1 ? `There is one ${noun.one}` : `All ${items(total)} cost the same`}, so there is no range to set.
        </p>
        {!same(value, anyPrice) && (
          <button type="button" onClick={() => onApply(anyPrice)} className="mt-3 h-11 rounded-lg border border-input px-4 font-medium transition-colors hover:bg-accent">
            Clear the old range
          </button>
        )}
      </section>
    );
  }

  const canApply = !idle && changed && count > 0;
  const canReset = !idle && !same(draft, anyPrice);
  const amount = count === total ? `all ${items(count)}` : items(count);

  return (
    <section data-slot="price-histogram" aria-labelledby={`${id}-title`} aria-busy={loading || undefined} className={shell}>
      {header}
      {problem}

      <p className={cn("mt-1 flex min-h-7 flex-wrap items-baseline gap-x-2 transition-opacity", loading && "opacity-60")}>
        {!idle && (
          <>
            <span className="text-xl font-medium tracking-[-0.02em]">{count === 0 ? `No ${noun.many}` : items(count)}</span>
            <span className="text-muted-foreground">{count === 0 || count === total ? words : `of ${number.format(total)}`}</span>
          </>
        )}
      </p>
      <p role="status" className="sr-only">
        {spoken}
      </p>

      {idle ? (
        <div className={cn("mt-3 grid place-items-center rounded-lg bg-muted px-4 text-center text-muted-foreground", loading && "animate-pulse motion-reduce:animate-none")} style={{ height: height + RAIL + REACH }}>
          {status === "ready" && <p className="text-pretty">No {noun.many} to filter yet. The range opens when there are some.</p>}
        </div>
      ) : (
        <>
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => endDrag(true)}
            // Pressing the chart must not take the focus away from the handle.
            onMouseDown={(event) => event.preventDefault()}
            className={cn("mt-3 touch-pan-y px-3.5 select-none", dragging ? "cursor-grabbing" : "cursor-default")}
            style={{ height: height + RAIL + REACH }}
          >
            <div ref={trackRef} className="@container relative">
              <div aria-hidden className={cn("relative transition-opacity", loading && "opacity-60")} style={{ height }}>
                <Bars bars={bars} tone="bg-input" />
                {peek && offer && <Bars bars={bars} tone="bg-brand/45" clip={clipTo(offer.range.min ?? lo, offer.range.max ?? top)} still />}
                <Bars bars={bars} tone="bg-brand" clip={clipTo(low, high)} still={dragging !== null} />
              </div>
              <div aria-hidden className="h-0.5 rounded-full bg-input" style={{ marginTop: RAIL - 1 }} />
              <div
                aria-hidden
                className={cn("-mt-0.5 h-0.5 bg-brand", dragging === null && "transition-[clip-path] duration-200 ease-[var(--ease-out-quint)]")}
                style={{ clipPath: clipTo(low, high) }}
              />
              {(["min", "max"] as const).map((side) => {
                const at = side === "min" ? low : high;
                return (
                  <div
                    key={side}
                    className={cn("pointer-events-none absolute left-0 -ml-5.5 size-11", dragging === null && "transition-transform duration-200 ease-[var(--ease-out-quint)]")}
                    style={{ top: height + RAIL - REACH, transform: `translateX(${percent(at)}cqw)` }}
                  >
                    <input
                      ref={side === "min" ? minRef : maxRef}
                      type="range"
                      min={lo}
                      max={top}
                      step={step}
                      value={at}
                      aria-label={side === "min" ? "Minimum price" : "Maximum price"}
                      aria-valuetext={side === "max" && draft.max === null && capped ? `${money.format(top)} or more` : money.format(draft[side] ?? at)}
                      onChange={(event) => move(side, Number(event.target.value))}
                      onKeyDown={(event) => onHandleKey(event, side)}
                      className="peer absolute inset-0 m-0 size-full opacity-0"
                    />
                    <span
                      aria-hidden
                      className={cn(
                        "absolute inset-2 rounded-full border bg-card transition-colors dark:bg-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                        dragging === side ? "border-brand" : "border-muted-foreground",
                      )}
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <div aria-hidden className="flex justify-between gap-4 text-xs text-muted-foreground">
            <span>{money.format(lo)}</span>
            <span className="text-right">
              {money.format(top)}
              {capped && " or more"}
            </span>
          </div>
        </>
      )}

      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
        {(["min", "max"] as const).map((side) => (
          <div key={side} className="min-w-0">
            <label htmlFor={`${id}-${side}`} className="text-xs text-muted-foreground">
              {side === "min" ? "Minimum" : "Maximum"}
            </label>
            <input
              id={`${id}-${side}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              disabled={idle}
              value={edit?.side === side ? edit.text : shown[side]}
              aria-describedby={note ? `${id}-note` : undefined}
              onClick={(event) => {
                if (!edit) event.currentTarget.select();
              }}
              onChange={(event) => {
                setEdit({ side, text: event.target.value });
                setNote(null);
              }}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commit();
                } else if (event.key === "Escape" && edit) {
                  event.preventDefault();
                  setEdit(null);
                }
              }}
              className="mt-1 h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base text-ellipsis disabled:bg-muted sm:text-[13px]"
            />
          </div>
        ))}
      </div>
      {note && (
        <p id={`${id}-note`} role="status" className="mt-2 text-pretty text-muted-foreground">
          {note}
        </p>
      )}

      <div className="mt-3 flex min-h-11 items-center">
        {offer ? (
          <button
            type="button"
            onClick={() => take(offer)}
            onPointerEnter={() => setPeek(true)}
            onPointerLeave={() => setPeek(false)}
            onFocus={() => setPeek(true)}
            onBlur={() => setPeek(false)}
            className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-lg border border-border px-3 py-1.5 text-left transition-colors hover:bg-accent"
          >
            <span className="font-medium">{offer.to === null ? "Remove the maximum" : `Go ${offer.side === "max" ? "up" : "down"} to ${money.format(offer.to)}`}</span>{" "}
            <span className="text-muted-foreground">
              {count === 0 ? items(offer.gain) : `${number.format(offer.gain)} more`}
              {offer.to !== null && ` for ${money.format(offer.cost)} ${offer.side === "max" ? "more" : "less"}`}
            </span>
          </button>
        ) : (
          !idle && <p className="text-muted-foreground">{canReset ? `Every ${noun.one} is in this range.` : "Move a handle to see how many stay."}</p>
        )}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={idle}
          aria-disabled={!canReset}
          onClick={() => canReset && change(anyPrice)}
          className="h-11 shrink-0 rounded-lg px-4 font-medium transition-colors hover:bg-accent aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-disabled:hover:bg-transparent"
        >
          Reset
        </button>
        <button
          type="button"
          disabled={idle}
          aria-disabled={!canApply}
          onClick={() => canApply && onApply(draft)}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-1.5 font-medium text-primary-foreground transition-opacity hover:opacity-90 aria-disabled:cursor-default aria-disabled:bg-secondary aria-disabled:text-secondary-foreground aria-disabled:hover:opacity-100"
        >
          {!idle && !changed && count > 0 && <CheckIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />}
          {idle ? "Apply" : count === 0 ? `No ${noun.many} to show` : `${changed ? "Show" : "Showing"} ${amount}`}
        </button>
      </div>
    </section>
  );
}
