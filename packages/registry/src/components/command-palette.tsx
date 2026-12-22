"use client";

import { useEffect, useId, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import { ArrowElbowDownLeftIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { cn } from "@/lib/utils";

export type Command = {
  id: string;
  label: string;
  group: string;
  icon?: ComponentType<{ className?: string }>;
  /** Extra words to match on, for example "dark appearance" on "Change theme". */
  keywords?: string;
  /** Shown on the right, for example ["G", "I"]. */
  shortcut?: string[];
  onSelect?: () => void;
};

export type CommandPaletteProps = {
  commands: Command[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeholder?: string;
  /** Opens on Cmd+K or Ctrl+K from anywhere on the page. */
  hotkey?: boolean;
  emptyAction?: (query: string) => ReactNode;
};

type Match = { score: number; hits: number[] };

/** Subsequence match that favours word starts and unbroken runs. Null means no match. */
export function fuzzyMatch(query: string, text: string): Match | null {
  const needle = query.toLowerCase().replace(/\s+/g, "");
  const hay = text.toLowerCase();
  if (!needle) return { score: 0, hits: [] };

  const direct = hay.indexOf(query.toLowerCase().trim());
  if (direct !== -1) {
    const wordStart = direct === 0 || /[\s/-]/.test(hay[direct - 1]!);
    return {
      score: 200 - direct + (wordStart ? 60 : 0) - hay.length * 0.1,
      hits: Array.from({ length: query.trim().length }, (_, i) => direct + i),
    };
  }

  const hits: number[] = [];
  let score = 0;
  let from = 0;
  for (const char of needle) {
    const at = hay.indexOf(char, from);
    if (at === -1) return null;
    const previous = hits.at(-1);
    if (previous !== undefined && at === previous + 1) score += 8;
    if (at === 0 || /[\s/-]/.test(hay[at - 1]!)) score += 10;
    score -= at - from;
    hits.push(at);
    from = at + 1;
  }
  return score > -needle.length * 3 ? { score, hits } : null;
}

function Highlight({ text, hits }: { text: string; hits: number[] }) {
  if (hits.length === 0) return text;
  const marked = new Set(hits);
  return [...text].map((char, index) =>
    marked.has(index) ? (
      <mark key={index} className="bg-transparent text-foreground underline decoration-brand decoration-2 underline-offset-[3px]">
        {char}
      </mark>
    ) : (
      char
    ),
  );
}

export function CommandPalette({
  commands,
  open,
  onOpenChange,
  placeholder = "Search or run a command",
  hotkey = true,
  emptyAction,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const { ref, ...dialogProps } = useModalDialog(open, onOpenChange);

  useEffect(() => {
    if (!hotkey) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.defaultPrevented) return;
      event.preventDefault();
      onOpenChange(!open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hotkey, open, onOpenChange]);

  // Reset while rendering, not after: a fast typist would lose the first letters.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQuery("");
      setCursor(0);
    }
  }

  const results = useMemo(() => {
    if (!query.trim()) return commands.map((command) => ({ command, hits: [] as number[], score: 0 }));
    return commands
      .flatMap((command) => {
        const label = fuzzyMatch(query, command.label);
        const extra = label ? null : fuzzyMatch(query, `${command.keywords ?? ""} ${command.group}`);
        if (label) return [{ command, hits: label.hits, score: label.score + 40 }];
        return extra && extra.score > 0 ? [{ command, hits: [], score: extra.score }] : [];
      })
      .sort((a, b) => b.score - a.score);
  }, [commands, query]);

  // While searching, the best match leads. Headings return when the query is empty.
  const groups = useMemo(() => {
    const map = new Map<string, { result: (typeof results)[number]; index: number }[]>();
    results.forEach((result, index) => {
      const key = query.trim() ? "Results" : result.command.group;
      map.set(key, [...(map.get(key) ?? []), { result, index }]);
    });
    return [...map];
  }, [results, query]);

  const active = Math.min(cursor, results.length - 1);

  function moveTo(index: number) {
    const next = (index + results.length) % results.length;
    setCursor(next);
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function run(command: Command | undefined) {
    if (!command) return;
    onOpenChange(false);
    command.onSelect?.();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || results.length === 0) return;
    const actions: Record<string, () => void> = {
      ArrowDown: () => moveTo(active + 1),
      ArrowUp: () => moveTo(active - 1),
      Home: () => moveTo(0),
      End: () => moveTo(results.length - 1),
      Enter: () => run(results[active]?.command),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  return (
    <dialog
      ref={ref}
      {...dialogProps}
      data-slot="command-palette"
      aria-label="Command palette"
      className={cn(
        "fixed inset-x-0 top-[max(12dvh,1rem)] mx-auto w-[calc(100%-1.5rem)] max-w-xl overflow-hidden rounded-xl border border-border bg-popover p-0 text-[13px] text-popover-foreground shadow-pop",
        "scale-[0.98] opacity-0 transition-[opacity,scale,display,overlay] duration-150 ease-[var(--ease-out-quint)] transition-discrete open:scale-100 open:opacity-100 starting:open:scale-[0.98] starting:open:opacity-0",
        "backdrop:bg-foreground/0 backdrop:transition-[background-color] backdrop:duration-150 open:backdrop:bg-black/30 dark:open:backdrop:bg-black/55",
      )}
    >
      <div onKeyDown={onKeyDown}>
        <div className="flex items-center gap-2.5 border-b border-border px-4 transition-colors focus-within:border-ring">
          <MagnifyingGlassIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
            }}
            role="combobox"
            aria-expanded
            aria-controls={`${baseId}-list`}
            aria-activedescendant={results.length ? `${baseId}-${active}` : undefined}
            aria-label={placeholder}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
          />
          <kbd className="rounded-md border border-border px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground">Esc</kbd>
        </div>

        <div ref={listRef} id={`${baseId}-list`} role="listbox" aria-label="Commands" className="max-h-[min(22rem,56dvh)] scroll-py-2 overflow-y-auto overscroll-contain p-1.5">
          {groups.map(([name, items]) => (
            <div key={name} role="group" aria-label={name}>
              <p aria-hidden className="px-2.5 pt-2.5 pb-1 text-xs text-muted-foreground">
                {name}
              </p>
              {items.map(({ result: { command, hits }, index }) => {
                const Icon = command.icon;
                const isActive = index === active;
                return (
                  <div
                    key={command.id}
                    id={`${baseId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isActive}
                    onPointerMove={() => index !== cursor && setCursor(index)}
                    onClick={() => run(command)}
                    className={cn(
                      "flex h-10 cursor-default items-center gap-3 rounded-md px-2.5 text-muted-foreground select-none sm:h-9",
                      isActive && "bg-accent text-foreground",
                    )}
                  >
                    {Icon && <Icon className="size-4 shrink-0" />}
                    <span className={cn("min-w-0 flex-1 truncate", !query.trim() && "text-foreground")}>
                      <Highlight text={command.label} hits={hits} />
                    </span>
                    {query.trim() && <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">{command.group}</span>}
                    {command.shortcut && (
                      <span className="hidden shrink-0 gap-1 sm:flex">
                        {command.shortcut.map((key) => (
                          <kbd key={key} className="grid h-5 min-w-5 place-items-center rounded-sm border border-border bg-card px-1 font-sans text-[11px] text-muted-foreground">
                            {key}
                          </kbd>
                        ))}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {results.length === 0 && (
            <div className="px-4 py-10 text-center">
              <p className="font-medium">Nothing matches &ldquo;{query}&rdquo;</p>
              <div className="mt-1 text-muted-foreground">{emptyAction?.(query) ?? "Try a shorter word or a different verb."}</div>
            </div>
          )}
        </div>

        <footer className="hidden items-center justify-between border-t border-border px-4 py-2 text-xs text-muted-foreground sm:flex">
          <span aria-live="polite">
            {results.length} {results.length === 1 ? "command" : "commands"}
          </span>
          <span className="flex items-center gap-1.5">
            Run <ArrowElbowDownLeftIcon aria-hidden className="size-3.5" />
          </span>
        </footer>
      </div>
    </dialog>
  );
}
