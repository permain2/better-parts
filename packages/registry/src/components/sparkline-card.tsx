"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";

export type SparkPoint = { date: string; value: number };

export type SparklineCardProps = {
  label: string;
  points: SparkPoint[];
  format?: Intl.NumberFormatOptions;
  lowerIsBetter?: boolean;
  locale?: string;
  className?: string;
};

const W = 240;
const H = 56;
const PAD = 5;

/** One metric with its history. Drag, hover or use the arrow keys to read any day. */
export function SparklineCard({ label, points, format, lowerIsBetter, locale = "en-US", className }: SparklineCardProps) {
  const id = useId();
  const [index, setIndex] = useState<number | null>(null);
  if (points.length < 2) return null;

  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const x = (i: number) => PAD + (i / (points.length - 1)) * (W - PAD * 2);
  const y = (value: number) => H - PAD - ((value - min) / span) * (H - PAD * 2);
  const path = points.map((point, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(point.value).toFixed(2)}`).join("");

  const last = points.length - 1;
  const current = index ?? last;
  const point = points[current]!;
  const change = (point.value - values[0]!) / Math.abs(values[0]! || 1);
  const good = lowerIsBetter ? change <= 0 : change >= 0;
  const number = new Intl.NumberFormat(locale, format);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
  const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });

  function onPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    setIndex(Math.max(0, Math.min(last, Math.round(ratio * last))));
  }

  function onKeyDown(event: KeyboardEvent) {
    const next = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setIndex(Math.max(0, Math.min(last, next)));
  }

  return (
    <article data-slot="sparkline-card" className={cn("min-w-0 rounded-xl border border-border bg-card p-4 tabular-nums", className)}>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <h3 className="truncate text-muted-foreground">{label}</h3>
        <time dateTime={point.date} className={cn("shrink-0 text-xs", index === null ? "text-muted-foreground" : "text-foreground")}>
          {day.format(new Date(point.date))}
        </time>
      </div>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-xl font-medium tracking-[-0.02em]">{number.format(point.value)}</span>
        <span className={cn("text-[13px] font-medium", good ? "text-success" : "text-destructive")}>{percent.format(change)}</span>
      </p>

      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label} by day`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={current}
        aria-valuetext={`${day.format(new Date(point.date))}: ${number.format(point.value)}`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setIndex(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setIndex(null)}
        className="relative mt-3 h-14 touch-pan-y rounded-md"
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
          <clipPath id={`${id}-clip`}>
            <rect width={x(current)} height={H + 10} y={-5} />
          </clipPath>
          <path d={path} fill="none" vectorEffect="non-scaling-stroke" className="stroke-input" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
          <path d={path} fill="none" clipPath={`url(#${id}-clip)`} vectorEffect="non-scaling-stroke" className="stroke-foreground" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        <span
          aria-hidden
          className="absolute size-2 -translate-1/2 rounded-full bg-brand ring-2 ring-card"
          style={{ left: `${(x(current) / W) * 100}%`, top: `${(y(point.value) / H) * 100}%` }}
        />
      </div>
    </article>
  );
}
