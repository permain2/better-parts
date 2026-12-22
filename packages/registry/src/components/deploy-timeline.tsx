"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRightIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CircleDashedIcon,
  CircleNotchIcon,
  GitBranchIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type DeployStage = {
  id: string;
  label: string;
  state: "waiting" | "running" | "passed" | "failed";
  /** Final duration. A running stage counts up from `startedAt`. */
  seconds?: number;
  startedAt?: number;
  log?: string[];
};

export type Deployment = {
  title: string;
  environment: string;
  branch: string;
  commit: string;
  author: string;
  url?: string;
  stages: DeployStage[];
};

export type DeployTimelineProps = {
  deployment: Deployment;
  onCancel?: () => void;
  onRetry?: () => void;
  onRollback?: () => void;
  className?: string;
};

const stageIcons = {
  waiting: { icon: CircleDashedIcon, className: "text-muted-foreground", word: "waiting" },
  running: { icon: CircleNotchIcon, className: "animate-spin text-brand", word: "running" },
  passed: { icon: CheckCircleIcon, className: "text-success", word: "passed" },
  failed: { icon: XCircleIcon, className: "text-destructive", word: "failed" },
} as const;

function clock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, "0")}s`;
}

function Elapsed({ stage }: { stage: DeployStage }) {
  const [now, setNow] = useState(stage.startedAt ?? 0);
  useEffect(() => {
    if (stage.state !== "running" || !stage.startedAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [stage.state, stage.startedAt]);
  if (stage.state === "waiting") return null;
  return clock(stage.state === "running" && stage.startedAt ? (now - stage.startedAt) / 1000 : (stage.seconds ?? 0));
}

function Log({ lines, live }: { lines: string[]; live: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (live && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [lines.length, live]);
  return (
    <pre ref={ref} tabIndex={0} className="max-h-44 overflow-auto rounded-lg bg-muted px-3 py-2.5 font-mono text-xs leading-5 [scrollbar-width:thin]">
      {lines.map((line, index) => (
        <code key={index} className={cn("block whitespace-pre", /error|failed/i.test(line) ? "text-destructive" : "text-muted-foreground")}>
          {line}
        </code>
      ))}
    </pre>
  );
}

export function DeployTimeline({ deployment, onCancel, onRetry, onRollback, className }: DeployTimelineProps) {
  const { stages } = deployment;
  const failed = stages.find((stage) => stage.state === "failed");
  const running = stages.find((stage) => stage.state === "running");
  const done = stages.every((stage) => stage.state === "passed");
  const [opened, setOpened] = useState<Record<string, boolean>>({});

  const status = failed
    ? { label: `Failed at ${failed.label.toLowerCase()}`, className: "text-destructive" }
    : done
      ? { label: "Live", className: "text-success" }
      : { label: running ? running.label : "Queued", className: "text-foreground" };
  const total = stages.reduce((sum, stage) => sum + (stage.seconds ?? 0), 0);

  const button = "h-8 rounded-lg border border-input px-3 font-medium transition-colors hover:bg-accent";

  return (
    <article data-slot="deploy-timeline" className={cn("overflow-hidden rounded-xl border border-border bg-card text-[13px] tabular-nums", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium">{deployment.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground">
            <span className="flex min-w-0 items-center gap-1">
              <GitBranchIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{deployment.branch}</span>
            </span>
            <span className="font-mono text-xs">{deployment.commit}</span>
            <span>by {deployment.author}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {failed && onRetry && (
            <button type="button" onClick={onRetry} className={button}>
              Retry
            </button>
          )}
          {!done && !failed && onCancel && (
            <button type="button" onClick={onCancel} className={button}>
              Cancel
            </button>
          )}
          {done && onRollback && (
            <button type="button" onClick={onRollback} className={button}>
              Roll back
            </button>
          )}
          {done && deployment.url && (
            <a href={deployment.url} className="flex h-8 items-center gap-1 rounded-lg bg-primary px-3 font-medium text-primary-foreground transition-opacity hover:opacity-90">
              Visit <ArrowUpRightIcon aria-hidden weight="bold" className="size-3" />
            </a>
          )}
        </div>
      </header>

      <div className="flex items-center justify-between gap-3 border-y border-border bg-muted/50 px-4 py-2 text-xs">
        <span aria-live="polite" className={cn("font-medium", status.className)}>
          {status.label}
        </span>
        <span className="text-muted-foreground">
          {deployment.environment}
          {(done || failed) && `, ${clock(total)} total`}
        </span>
      </div>

      <ol className="p-2">
        {stages.map((stage) => {
          const { icon: Icon, className: tone, word } = stageIcons[stage.state];
          const hasLog = Boolean(stage.log?.length);
          const open = hasLog && (opened[stage.id] ?? stage.state === "failed");
          return (
            <li key={stage.id}>
              <button
                type="button"
                disabled={!hasLog}
                aria-expanded={hasLog ? open : undefined}
                onClick={() => setOpened({ ...opened, [stage.id]: !open })}
                className="flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors enabled:hover:bg-accent/60"
              >
                <Icon aria-hidden weight={stage.state === "passed" || stage.state === "failed" ? "fill" : "bold"} className={cn("size-4 shrink-0", tone)} />
                <span className={cn("flex-1", stage.state === "waiting" && "text-muted-foreground")}>
                  {stage.label}
                  <span className="sr-only">, {word}</span>
                </span>
                <span className="text-muted-foreground">
                  <Elapsed stage={stage} />
                </span>
                <CaretRightIcon aria-hidden className={cn("size-3 text-muted-foreground transition-transform duration-150", open && "rotate-90", !hasLog && "opacity-0")} />
              </button>
              {open && (
                <div className="py-1.5 pr-2 pl-8.5">
                  <Log lines={stage.log!} live={stage.state === "running"} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
