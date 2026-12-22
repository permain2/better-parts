"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type CodeTab = {
  id: string;
  label: string;
  code: string;
  /** One line above the code: a file path or where to run it. */
  caption?: ReactNode;
  /** Shell commands get a prompt sign that is never copied. */
  shell?: boolean;
};

export type CodeTabsProps = {
  tabs: CodeTab[];
  defaultTab?: string;
  /** Tabs sharing a key switch together and remember the choice. */
  syncKey?: string;
  onCopy?: (tab: CodeTab) => void;
  className?: string;
};

/** The same command for four package managers. */
export function packageTabs(command: { run: string } | { install: string }): CodeTab[] {
  const lines =
    "run" in command
      ? { npm: `npx ${command.run}`, pnpm: `pnpm dlx ${command.run}`, bun: `bunx ${command.run}`, yarn: `yarn dlx ${command.run}` }
      : { npm: `npm install ${command.install}`, pnpm: `pnpm add ${command.install}`, bun: `bun add ${command.install}`, yarn: `yarn add ${command.install}` };
  return Object.entries(lines).map(([id, code]) => ({ id, label: id, code, shell: true }));
}

const syncEvent = "code-tabs:change";

/** Copies text and reports success for 1.6 seconds. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard access is denied on http and inside some iframes.
      const area = Object.assign(document.createElement("textarea"), { value: text });
      area.style.cssText = "position:fixed;opacity:0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  }
  return { copied, copy };
}

export function CodeTabs({ tabs, defaultTab, syncKey, onCopy, className }: CodeTabsProps) {
  const baseId = useId();
  const [selected, setSelected] = useState(defaultTab ?? tabs[0]?.id);
  const { copied, copy } = useCopy();
  const tab = tabs.find((item) => item.id === selected) ?? tabs[0];

  useEffect(() => {
    if (!syncKey) return;
    const stored = localStorage.getItem(`code-tabs:${syncKey}`);
    if (stored) setSelected(stored);
    const onSync = (event: Event) => {
      const { key, id } = (event as CustomEvent<{ key: string; id: string }>).detail;
      if (key === syncKey) setSelected(id);
    };
    window.addEventListener(syncEvent, onSync);
    return () => window.removeEventListener(syncEvent, onSync);
  }, [syncKey]);

  if (!tab) return null;

  function select(id: string) {
    setSelected(id);
    if (!syncKey) return;
    localStorage.setItem(`code-tabs:${syncKey}`, id);
    window.dispatchEvent(new CustomEvent(syncEvent, { detail: { key: syncKey, id } }));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = tabs.findIndex((item) => item.id === tab!.id);
    const next = (index + step + tabs.length) % tabs.length;
    select(tabs[next]!.id);
    (event.currentTarget.children[next] as HTMLElement).focus();
  }

  return (
    <div data-slot="code-tabs" className={cn("min-w-0 overflow-hidden rounded-xl border border-border bg-card", className)}>
      <div className="flex items-center gap-2 border-b border-border pr-1.5">
        <div role="tablist" aria-label="Variant" onKeyDown={onKeyDown} className="flex min-w-0 flex-1 gap-4 overflow-x-auto px-4 [scrollbar-width:none]">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`${baseId}-${item.id}`}
              aria-selected={item.id === tab.id}
              aria-controls={`${baseId}-panel`}
              tabIndex={item.id === tab.id ? 0 : -1}
              onClick={() => select(item.id)}
              className={cn(
                "relative h-10 shrink-0 text-[13px] whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:-outline-offset-2",
                "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:scale-x-50 after:bg-foreground after:opacity-0 after:transition-[scale,opacity] after:duration-200 after:ease-[var(--ease-out-quint)]",
                item.id === tab.id && "font-medium text-foreground after:scale-x-100 after:opacity-100",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            void copy(tab.code);
            onCopy?.(tab);
          }}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors hover:bg-accent"
        >
          {copied ? <CheckIcon aria-hidden weight="bold" className="size-3.5 text-success" /> : <CopyIcon aria-hidden className="size-3.5" />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-${tab.id}`}>
        {tab.caption && <p className="px-4 pt-3 text-xs text-muted-foreground">{tab.caption}</p>}
        <pre tabIndex={0} className="overflow-x-auto px-4 py-3 font-mono text-[13px] leading-6 [scrollbar-width:thin] focus-visible:-outline-offset-2">
          {tab.code.split("\n").map((line, index) => (
            <code key={index} className="block min-h-6">
              {tab.shell && line && (
                <span aria-hidden className="mr-2 text-muted-foreground select-none">
                  $
                </span>
              )}
              {line}
            </code>
          ))}
        </pre>
      </div>
    </div>
  );
}
