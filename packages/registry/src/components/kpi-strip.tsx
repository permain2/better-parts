"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type KpiMetric = {
  id: string;
  label: string;
  value: number;
  previous: number;
  format?: Intl.NumberFormatOptions;
  /** Set when a falling number is good news: churn, burn, latency. */
  lowerIsBetter?: boolean;
};

export type KpiPeriod = {
  id: string;
  label: string;
  /** Read after "vs", for example "previous 30 days". */
  compareTo: string;
  metrics: KpiMetric[];
};

export type KpiStripProps = {
  periods: KpiPeriod[];
  defaultPeriod?: string;
  title?: ReactNode;
  locale?: string;
  /** Makes each metric selectable, for example to drive the chart below it. */
  selected?: string;
  onSelect?: (metricId: string) => void;
  onPeriodChange?: (periodId: string) => void;
  className?: string;
};

/** Counts from the old value to the new one without re-rendering React. */
function AnimatedNumber({ value, format }: { value: number; format: Intl.NumberFormat }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);

  useLayoutEffect(() => {
    const node = ref.current;
    const from = shown.current;
    if (!node || from === value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      shown.current = value;
      return;
    }
    node.textContent = format.format(from);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, (now - start) / 420);
      shown.current = progress === 1 ? value : from + (value - from) * (1 - (1 - progress) ** 4);
      node.textContent = format.format(shown.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, format]);

  return <span ref={ref}>{format.format(value)}</span>;
}

function Delta({ metric, locale }: { metric: KpiMetric; locale: string }) {
  const change = metric.previous === 0 ? 0 : (metric.value - metric.previous) / Math.abs(metric.previous);
  const flat = Math.abs(change) < 0.0005;
  const good = metric.lowerIsBetter ? change < 0 : change > 0;
  const Icon = flat ? ArrowRightIcon : change > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
  const text = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(change);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-[13px] font-medium",
        flat ? "text-muted-foreground" : good ? "text-success" : "text-destructive",
      )}
    >
      <Icon aria-hidden weight="bold" className="size-3" />
      {text}
      <span className="sr-only">{flat ? ", unchanged" : good ? ", improving" : ", worsening"}</span>
    </span>
  );
}

export function KpiStrip({
  periods,
  defaultPeriod,
  title,
  locale = "en-US",
  selected,
  onSelect,
  onPeriodChange,
  className,
}: KpiStripProps) {
  const [periodId, setPeriodId] = useState(defaultPeriod ?? periods[0]?.id);
  const period = periods.find((item) => item.id === periodId) ?? periods[0];
  if (!period) return null;

  const Cell = onSelect ? "button" : "div";

  // Three metrics fit side by side long before six do.
  const few = period.metrics.length <= 3;

  return (
    <section
      data-slot="kpi-strip"
      className={cn("@container overflow-hidden rounded-xl border border-border bg-card tabular-nums", className)}
    >
      <header className="flex items-center justify-between gap-3 border-b border-border py-2 pr-2 pl-4">
        <p className="min-w-0 truncate text-[13px]">
          {title && <span className="mr-2 font-medium">{title}</span>}
          <span className="text-muted-foreground">vs {period.compareTo}</span>
        </p>
        {periods.length > 1 && (
          <div role="group" aria-label="Period" className="flex shrink-0 rounded-lg bg-muted p-0.5">
            {periods.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === period.id}
                onClick={() => {
                  setPeriodId(item.id);
                  onPeriodChange?.(item.id);
                }}
                className={cn(
                  "h-7 min-w-9 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
                  item.id === period.id && "bg-card text-foreground shadow-[0_0_0_1px_var(--border)]",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* gap-px over a border-coloured ground gives exact hairlines at every wrap. */}
      <div className={cn("grid grid-cols-2 gap-px bg-border", few ? "@md:auto-cols-fr @md:grid-flow-col @md:grid-cols-none" : "@2xl:auto-cols-fr @2xl:grid-flow-col @2xl:grid-cols-none")}>
        {period.metrics.map((metric) => {
          const format = new Intl.NumberFormat(locale, metric.format);
          const active = selected === metric.id;
          return (
            <Cell
              key={metric.id}
              {...(onSelect && {
                type: "button" as const,
                "aria-pressed": active,
                onClick: () => onSelect(metric.id),
              })}
              className={cn(
                "relative min-w-0 bg-card px-4 py-3.5 text-left last:odd:col-span-2",
                few ? "@md:last:odd:col-span-1" : "@2xl:last:odd:col-span-1",
                onSelect && "transition-colors hover:bg-muted/60 focus-visible:-outline-offset-2",
                "after:absolute after:inset-x-4 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-brand after:transition-transform after:duration-200 after:ease-[var(--ease-out-quint)]",
                active && "after:scale-x-100",
              )}
            >
              <span className="block truncate text-[13px] text-muted-foreground">{metric.label}</span>
              <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className="text-xl font-medium tracking-[-0.02em] @md:text-2xl">
                  <AnimatedNumber value={metric.value} format={format} />
                </span>
                <Delta metric={metric} locale={locale} />
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                from {format.format(metric.previous)}
              </span>
            </Cell>
          );
        })}
      </div>
    </section>
  );
}
