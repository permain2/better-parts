"use client";

import { useEffect, useState } from "react";
import {
  ArrowsClockwiseIcon,
  CaretDownIcon,
  CheckCircleIcon,
  ClockCountdownIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type DataSource = {
  id: string;
  name: string;
  /** Epoch milliseconds of the last successful sync. */
  syncedAt: number;
  /** How often this source is expected to sync, in seconds. */
  everySeconds: number;
};

export type SourceFreshnessProps = {
  sources: DataSource[];
  /** Resolve with the new sync time. The row shows progress until it settles. */
  onRefresh?: (sourceId: string) => Promise<number>;
  defaultOpen?: boolean;
  className?: string;
};

type State = "live" | "late" | "stale";

const states = {
  live: { label: "Live", icon: CheckCircleIcon, className: "text-success" },
  late: { label: "Late", icon: ClockCountdownIcon, className: "text-warning" },
  stale: { label: "Stale", icon: WarningIcon, className: "text-destructive" },
} satisfies Record<State, unknown>;

function readState(source: DataSource, now: number): State {
  const missed = (now - source.syncedAt) / 1000 / source.everySeconds;
  return missed <= 1.5 ? "live" : missed <= 4 ? "late" : "stale";
}

function ago(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function every(seconds: number) {
  if (seconds < 3600) return `every ${Math.round(seconds / 60)} min`;
  return seconds === 3600 ? "hourly" : `every ${Math.round(seconds / 3600)} h`;
}

export function SourceFreshness({ sources, onRefresh, defaultOpen = false, className }: SourceFreshnessProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [now, setNow] = useState<number | null>(null);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());

  // The clock starts after mount so server and client markup agree.
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const rows = sources.map((source) => ({
    ...source,
    syncedAt: Math.max(source.syncedAt, overrides[source.id] ?? 0),
  }));
  const worst = now
    ? rows.map((row) => readState(row, now)).reduce<State>((a, b) => (a === "stale" || b === "stale" ? "stale" : a === "late" || b === "late" ? "late" : "live"), "live")
    : "live";
  const liveCount = now ? rows.filter((row) => readState(row, now) === "live").length : rows.length;
  const Summary = states[worst].icon;

  async function refresh(ids: string[]) {
    if (!onRefresh) return;
    setPending((current) => new Set([...current, ...ids]));
    setFailed((current) => new Set([...current].filter((id) => !ids.includes(id))));
    await Promise.all(
      ids.map(async (id) => {
        try {
          const syncedAt = await onRefresh(id);
          setOverrides((current) => ({ ...current, [id]: syncedAt }));
        } catch {
          setFailed((current) => new Set([...current, id]));
        } finally {
          setPending((current) => new Set([...current].filter((item) => item !== id)));
        }
      }),
    );
  }

  return (
    <section
      data-slot="source-freshness"
      className={cn("@container overflow-hidden rounded-xl border border-border bg-card text-[13px] tabular-nums", className)}
    >
      <div className="flex h-11 items-center gap-1 pr-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl pl-4 text-left focus-visible:-outline-offset-2"
        >
          <Summary aria-hidden weight="fill" className={cn("size-4 shrink-0", states[worst].className)} />
          <span className="shrink-0 font-medium">
            {liveCount} of {rows.length} sources live
          </span>
          <span className="hidden min-w-0 flex-1 truncate text-muted-foreground @lg:block">
            {now &&
              rows
                .filter((row) => readState(row, now) !== "live")
                .map((row) => `${row.name} last synced ${ago(now - row.syncedAt)}`)
                .join(", ")}
          </span>
          <CaretDownIcon
            aria-hidden
            className={cn("ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")}
          />
        </button>
        {onRefresh && (
          <button
            type="button"
            disabled={pending.size > 0}
            onClick={() => refresh(rows.map((row) => row.id))}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 font-medium transition-colors hover:bg-accent disabled:text-muted-foreground"
          >
            <ArrowsClockwiseIcon aria-hidden className={cn("size-3.5", pending.size > 0 && "animate-spin")} />
            <span className="hidden @sm:inline">{pending.size > 0 ? "Refreshing" : "Refresh all"}</span>
            <span className="sr-only @sm:hidden">Refresh all</span>
          </button>
        )}
      </div>

      <div
        className={cn(
          "grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-[var(--ease-out-quint)]",
          open && "grid-rows-[1fr]",
        )}
      >
        <ul className="min-h-0 overflow-hidden" inert={!open}>
          {rows.map((row) => {
            const state = now ? readState(row, now) : "live";
            const { icon: Icon, label, className: tone } = states[state];
            const busy = pending.has(row.id);
            return (
              <li
                key={row.id}
                className="grid min-h-10 grid-cols-[1fr_auto_auto] items-center gap-3 border-t border-border py-1 pr-1.5 pl-4 @lg:grid-cols-[1.4fr_1fr_1fr_auto_auto]"
              >
                <span className="truncate">{row.name}</span>
                <span className="hidden text-muted-foreground @lg:block">{every(row.everySeconds)}</span>
                <span className="hidden text-muted-foreground @lg:block" suppressHydrationWarning>
                  {failed.has(row.id) ? (
                    <span className="text-destructive">Could not reach source</span>
                  ) : (
                    now && ago(now - row.syncedAt)
                  )}
                </span>
                <span className={cn("flex items-center gap-1.5", tone)}>
                  <Icon aria-hidden weight="fill" className="size-3.5" />
                  <span className="@lg:min-w-9">{label}</span>
                  <span className="text-muted-foreground @lg:hidden">{now && ago(now - row.syncedAt)}</span>
                </span>
                {onRefresh ? (
                  <button
                    type="button"
                    aria-label={`Refresh ${row.name}`}
                    disabled={busy}
                    onClick={() => refresh([row.id])}
                    className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <ArrowsClockwiseIcon aria-hidden className={cn("size-3.5", busy && "animate-spin")} />
                  </button>
                ) : (
                  <span />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
