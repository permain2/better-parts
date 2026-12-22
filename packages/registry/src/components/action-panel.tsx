"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { CaretRightIcon, CheckCircleIcon, CircleNotchIcon, MagnifyingGlassIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { popoverClass, useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { cn } from "@/lib/utils";

/**
 * `mod` is Cmd on a Mac and Ctrl elsewhere, for example "mod+shift+e". It is
 * required because the keys also work while someone types in the filter. Leave
 * out the keys that edit text: mod with A, C, V, X or Z.
 */
export type Shortcut = `mod+${string}`;

export type PanelTarget = {
  /** Matches `data-row` on the row, which is where focus returns. */
  id: string;
  name: string;
};

export type PanelChoice = {
  /** Unique across the whole panel, submenus included. */
  id: string;
  label: string;
  /** Extra words to match on, for example "chase nudge" on "Send reminder". */
  keywords?: string;
  /** Set it to switch the action off. Shown next to the label. */
  disabledReason?: string;
};

export type PanelAction = PanelChoice & {
  group?: string;
  shortcut?: Shortcut;
  /** Choices one level down. A function is called with the row each time it opens. */
  submenu?: PanelChoice[] | ((target: PanelTarget) => Promise<PanelChoice[]>);
  /** Moves the action to its own last group and asks this before it runs. */
  destructive?: { question: string; consequence: string; confirm: string; keep: string };
};

export type ActionPanelProps = {
  /** The selected row, or null when there is none. */
  target: PanelTarget | null;
  /** What can be done with that row. The first two plain actions also run on Enter and mod+Enter. */
  actions: PanelAction[];
  /** Resolve with one line in the past tense. Throw an Error to show its message with a retry. */
  onRun: (action: PanelChoice, target: PanelTarget) => string | Promise<string>;
  /** The list. Each row needs `data-row={id}` and has to be focusable. */
  children: ReactNode;
  /** Shown while nothing is selected. */
  emptyReason?: string;
  openShortcut?: Shortcut;
  /** Ids of actions whose keys this person has already used. */
  defaultLearned?: string[];
  /** Called the first time someone uses an action's own keys. Save it to keep the hint away. */
  onLearn?: (actionId: string) => void;
  className?: string;
};

type Level = {
  key: number;
  action: PanelAction;
  step: "menu" | "confirm";
  state: "ready" | "loading" | "failed";
  choices: PanelChoice[];
  error?: string;
  byKeys: boolean;
  /** Where the level above was, so going back changes nothing. */
  from: { query: string; cursor: number };
};

type Run = {
  key: number;
  state: "running" | "done" | "failed" | "blocked";
  text: string;
  /** The action whose keys would have skipped the panel. */
  lesson?: PanelAction | null;
  retry?: () => void;
};

const EDITABLE = "input:not([type=checkbox], [type=radio], [type=button]), textarea, select, [contenteditable]:not([contenteditable=false]), dialog[open], [popover]";
/** Space the panel needs around its list: the two header rows, the gap and the window edge. */
const CHROME = 104;

const subscribe = () => () => {};
const useMac = () => useSyncExternalStore(subscribe, () => /mac|iphone|ipad/i.test(navigator.platform), () => false);

const messageOf = (error: unknown) => (error instanceof Error && error.message ? error.message : "Something went wrong.");

function pressed(event: globalThis.KeyboardEvent, shortcut: Shortcut, mac: boolean) {
  const parts = shortcut.toLowerCase().split("+");
  // Layouts without Latin letters still report which key it was.
  const key = /^[a-z]$/i.test(event.key) || !event.code.startsWith("Key") ? event.key : event.code.slice(3);
  const [mod, other] = mac ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
  return mod && !other && !event.altKey && event.shiftKey === parts.includes("shift") && key.toLowerCase() === parts.at(-1);
}

function keyNames(keys: string, mac: boolean) {
  const names: Record<string, string> = { mod: mac ? "\u2318" : "Ctrl", shift: mac ? "\u21E7" : "Shift" };
  return keys.split("+").map((key) => names[key.toLowerCase()] ?? key.charAt(0).toUpperCase() + key.slice(1));
}

const ariaKeys = (keys: string, mac: boolean) => keys.split("+").map((key) => (key === "mod" ? (mac ? "Meta" : "Control") : key.charAt(0).toUpperCase() + key.slice(1))).join("+");

function Keys({ keys, mac }: { keys: string; mac: boolean }) {
  return (
    <span className="inline-flex shrink-0 gap-1 [@media(pointer:coarse)]:hidden">
      {keyNames(keys, mac).map((name) => (
        <kbd key={name} className="grid h-5 min-w-5 place-items-center rounded-sm border border-border bg-card px-1 font-sans text-[11px] font-normal text-muted-foreground">
          {name}
        </kbd>
      ))}
    </span>
  );
}

/** Cuts in the middle, because the end of a name is often what tells two rows apart. */
function MiddleCut({ text }: { text: string }) {
  const at = text.length > 24 ? text.length - 12 : text.length;
  return (
    <span title={text} className="flex min-w-0 flex-1">
      <span className="overflow-hidden text-ellipsis whitespace-pre">{text.slice(0, at)}</span>
      <span className="shrink-0 whitespace-pre">{text.slice(at)}</span>
    </span>
  );
}

/** Groups in the order they first appear, with everything destructive last. */
function arrange(actions: PanelAction[]) {
  const sections = new Map<string, PanelAction[]>();
  for (const action of actions) if (!action.destructive) sections.set(action.group ?? "", [...(sections.get(action.group ?? "") ?? []), action]);
  const list = [...sections].map(([name, items]) => ({ name, items, apart: false }));
  const destructive = actions.filter((action) => action.destructive);
  return destructive.length ? [...list, { name: "", items: destructive, apart: list.length > 0 }] : list;
}

/** Start of the label, then start of a word, then anywhere, then keywords. 0 is no match. */
function rank(query: string, action: PanelAction) {
  const label = action.label.toLowerCase();
  if (label.startsWith(query)) return 4;
  if (label.includes(` ${query}`)) return 3;
  if (label.includes(query)) return 2;
  const all = `${label} ${action.keywords ?? ""} ${action.group ?? ""}`.toLowerCase();
  return query.split(/\s+/).every((word) => all.includes(word)) ? 1 : 0;
}

export function ActionPanel({
  target,
  actions,
  onRun,
  children,
  emptyReason = "Select a row to see its actions.",
  openShortcut = "mod+k",
  defaultLearned = [],
  onLearn,
  className,
}: ActionPanelProps) {
  const mac = useMac();
  const baseId = useId();
  const pop = useAnchoredPopover({ align: "end" });
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [path, setPath] = useState<Level[]>([]);
  const [size, setSize] = useState<{ max: number; height?: number }>({ max: 336 });
  const [run, setRun] = useState<Run | null>(null);
  const [learned, setLearned] = useState(defaultLearned);

  const rowsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const serial = useRef(0);
  const inFlight = useRef(new Set<string>());
  const wasOpen = useRef(false);
  const shownId = useRef(target?.id);
  const latest = useRef({ target, onRun });
  useEffect(() => {
    latest.current = { target, onRun };
  });

  const top = path.at(-1);
  const plain = arrange(actions).flatMap((section) => section.items).filter((action) => !action.destructive && !action.submenu);
  const [primary, secondary] = plain;
  const keysOf = (action: PanelAction): string | undefined => action.shortcut ?? (action.id === primary?.id ? "enter" : action.id === secondary?.id ? "mod+enter" : undefined);

  const available: PanelAction[] =
    top?.step === "confirm"
      ? [
          { id: "keep", label: top.action.destructive!.keep },
          { id: "confirm", label: top.action.destructive!.confirm },
        ]
      : (top?.choices ?? actions);
  const search = query.trim().toLowerCase();
  const sections = search
    ? [
        {
          name: "",
          apart: false,
          items: arrange(available)
            .flatMap((section) => section.items)
            .map((action) => ({ action, score: rank(search, action) }))
            .filter(({ score }) => score > 0)
            .sort((a, b) => b.score - a.score)
            .map(({ action }) => action),
        },
      ]
    : arrange(available);
  const shown = sections.flatMap((section) => section.items);
  const active = Math.max(0, Math.min(cursor, shown.length - 1));

  const findRow = (id: string) => rowsRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`) ?? null;
  function focusRow() {
    const id = latest.current.target?.id;
    ((id && findRow(id)) || rowsRef.current)?.focus();
  }

  useEffect(() => {
    if (!pop.open && !wasOpen.current) return;
    wasOpen.current = pop.open;
    const frame = requestAnimationFrame(() => {
      const panel = pop.panelRef.current;
      if (pop.open) {
        // From here on the panel keeps this height, whatever the filter or a submenu shows.
        setSize((current) => ({ ...current, height: bodyRef.current?.offsetHeight }));
        // On touch the field would bring up a keyboard over the sheet nobody asked for.
        (matchMedia("(pointer: coarse)").matches ? panel : inputRef.current)?.focus();
        return;
      }
      // Someone who pressed on another control keeps the focus there.
      const focused = document.activeElement;
      if (!focused || focused === document.body || focused === pop.triggerRef.current || panel?.contains(focused)) focusRow();
    });
    return () => cancelAnimationFrame(frame);
  }, [pop.open, pop.panelRef, pop.triggerRef]);

  // Another row is selected, or this one is gone. Never leave the panel open over the wrong row.
  useEffect(() => {
    const before = shownId.current;
    shownId.current = target?.id;
    if (before === undefined || before === target?.id) return;
    pop.close();
    if (!findRow(before) && document.activeElement === document.body) focusRow();
  }, [target?.id, pop.close]);

  /** Every way in goes through the button, so every opening starts clean. */
  function onTriggerClick() {
    if (pop.open) return;
    const box = pop.triggerRef.current!.getBoundingClientRect();
    const sheet = window.innerWidth < 640;
    const room = Math.max(box.top, window.innerHeight - box.bottom) - CHROME;
    setSize({ max: sheet ? window.innerHeight * 0.5 : Math.max(120, Math.min(336, room)) });
    setQuery("");
    setCursor(0);
    setPath([]);
    pointer.current = null;
  }

  function openByKeys() {
    pop.triggerRef.current?.click();
    // The first letters of a fast typist belong in the field.
    inputRef.current?.focus();
  }

  async function load(key: number, action: PanelAction, row: PanelTarget) {
    if (typeof action.submenu !== "function") return;
    const patch = (change: Partial<Level>) => setPath((levels) => levels.map((level) => (level.key === key ? { ...level, ...change } : level)));
    patch({ state: "loading" });
    try {
      patch({ state: "ready", choices: await action.submenu(row) });
    } catch (error) {
      patch({ state: "failed", error: messageOf(error) });
    }
  }

  function enter(action: PanelAction, byKeys: boolean) {
    if (!target) return;
    const key = ++serial.current;
    const step = action.destructive ? "confirm" : "menu";
    const choices = Array.isArray(action.submenu) ? action.submenu : [];
    const from = byKeys ? { query: "", cursor: 0 } : { query, cursor: active };
    setPath([...(byKeys ? [] : path), { key, action, step, choices, state: "ready", byKeys, from }]);
    setQuery("");
    setCursor(0);
    if (step === "menu") void load(key, action, target);
  }

  function back() {
    if (!top) return;
    setPath(path.slice(0, -1));
    setQuery(top.from.query);
    setCursor(top.from.cursor);
    inputRef.current?.focus();
  }

  async function start(action: PanelChoice, row: PanelTarget, title: string, lesson: PanelAction | null) {
    const job = `${action.id} ${row.id}`;
    if (inFlight.current.has(job)) return;
    inFlight.current.add(job);
    const key = ++serial.current;
    setRun({ key, state: "running", text: `${title}, ${row.name}` });
    try {
      const text = await latest.current.onRun(action, row);
      // A newer action owns the line by now. Only a failure may take it back.
      setRun((current) => (current?.key === key ? { key, state: "done", text, lesson } : current));
    } catch (error) {
      setRun({ key, state: "failed", text: `${title} did not go through for ${row.name}. ${messageOf(error)}`, retry: () => void start(action, row, title, lesson) });
    } finally {
      inFlight.current.delete(job);
    }
  }

  /** Runs without the panel: from the keys, or from the button that names the primary action. */
  function runDirectly(action: PanelAction, lesson: PanelAction | null) {
    if (!target) return;
    if (action.disabledReason) return setRun({ key: ++serial.current, state: "blocked", text: `${action.label} is off: ${action.disabledReason}` });
    pop.close();
    void start(action, target, action.label, lesson);
  }

  function pressKeys(action: PanelAction | undefined) {
    if (!action || !target) return;
    if (!action.disabledReason && !learned.includes(action.id)) {
      setLearned([...learned, action.id]);
      onLearn?.(action.id);
    }
    if (action.disabledReason || !(action.submenu || action.destructive)) return runDirectly(action, null);
    if (!pop.open) openByKeys();
    enter(action, true);
  }

  function choose(action: PanelAction | undefined) {
    if (!action || !target || action.disabledReason) return;
    if (top?.step === "confirm" && action.id === "keep") return pop.close();
    if (top?.step !== "confirm" && (action.destructive || action.submenu)) return enter(action, false);
    const root = path[0];
    const picked = top?.step === "confirm" ? top.action : action;
    const title = root?.step === "menu" ? `${root.action.label}: ${picked.label}` : picked.label;
    // Close first: that hands the focus back to the row, and the action may remove the row.
    pop.close();
    void start(picked, target, title, root ? (root.byKeys ? null : root.action) : picked);
  }

  // No dependency list: the handler always sees the row and actions on screen.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const from = event.target instanceof Element ? event.target : null;
      if (from?.closest(EDITABLE) && !pop.panelRef.current?.contains(from)) return;
      const opens = pressed(event, openShortcut, mac);
      const action = opens ? undefined : actions.find((item) => item.shortcut && pressed(event, item.shortcut, mac));
      if (!opens && !action) return;
      event.preventDefault();
      if (event.repeat) return;
      if (action) pressKeys(action);
      else if (pop.open) pop.close();
      else openByKeys();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function onRowsKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.defaultPrevented || event.shiftKey || event.altKey || event.nativeEvent.isComposing) return;
    // A link or a button inside a row keeps its own Enter.
    const control = (event.target as Element).closest("a, button, input, textarea, select");
    if (control && !control.hasAttribute("data-row")) return;
    event.preventDefault();
    if (!event.repeat) pressKeys((mac ? event.metaKey : event.ctrlKey) ? secondary : primary);
  }

  function moveTo(index: number) {
    if (shown.length === 0) return;
    const next = (index + shown.length) % shown.length;
    setCursor(next);
    bodyRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  }

  const clear = () => {
    setQuery("");
    setCursor(0);
    inputRef.current?.focus();
  };
  const reload = () => {
    if (top && target) void load(top.key, top.action, target);
    inputRef.current?.focus();
  };

  function onPanelKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    const onButton = (event.target as Element).closest("button");
    if (event.key === "Escape") {
      event.preventDefault();
      if (top) back();
      else pop.close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveTo(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && !onButton) {
      event.preventDefault();
      if (event.repeat) return;
      if (mac ? event.metaKey : event.ctrlKey) pressKeys(secondary);
      else if (top?.state === "failed") reload();
      else if (shown.length === 0 && query) clear();
      else choose(shown[active]);
    } else if (event.key === "Backspace" && !query && top && !onButton) {
      event.preventDefault();
      back();
    } else if (event.key.length === 1 && event.target === event.currentTarget) inputRef.current?.focus();
  }

  /** A list that moves under a resting pointer must not steal the highlight. */
  function onOptionPointerMove(event: PointerEvent, index: number) {
    const last = pointer.current;
    pointer.current = { x: event.screenX, y: event.screenY };
    if (last && (last.x !== event.screenX || last.y !== event.screenY) && index !== active) setCursor(index);
  }

  const confirming = top?.step === "confirm" ? top.action.destructive : undefined;
  const fieldLabel = confirming ? confirming.question : top ? `Filter: ${top.action.label}` : "Filter actions";
  const loading = top?.state === "loading";
  const lesson = run?.state === "done" && run.lesson && !learned.includes(run.lesson.id) ? keysOf(run.lesson) : undefined;

  return (
    <div data-slot="action-panel" className={cn("w-full min-w-0 overflow-hidden rounded-xl border border-border bg-card text-[13px] text-card-foreground", className)}>
      <div ref={rowsRef} tabIndex={-1} onKeyDown={onRowsKeyDown} className="outline-none">
        {children}
      </div>

      <footer className="flex min-h-14 items-center gap-2 border-t border-border px-4 py-2">
        <div aria-live="polite" className="min-w-0 flex-1">
          {run && (
            <div
              key={`${run.key}-${run.state}`}
              className={cn("flex items-center gap-2 transition-opacity duration-100 ease-[var(--ease-out-quint)] starting:opacity-0", run.state === "running" && "text-muted-foreground delay-150")}
            >
              {run.state === "running" && <CircleNotchIcon aria-label="Running" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />}
              {run.state === "done" && <CheckCircleIcon aria-hidden weight="fill" className="size-4 shrink-0 text-success" />}
              {(run.state === "failed" || run.state === "blocked") && (
                <WarningCircleIcon aria-hidden weight="fill" className={cn("size-4 shrink-0", run.state === "failed" ? "text-destructive" : "text-warning")} />
              )}
              <div className="min-w-0">
                <p title={run.text} className="line-clamp-2 break-words sm:line-clamp-3">
                  {run.text}
                </p>
                {lesson && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground [@media(pointer:coarse)]:hidden">
                    Next time press <Keys keys={lesson} mac={mac} />
                  </p>
                )}
              </div>
              {run.retry && (
                <button
                  type="button"
                  onClick={() => {
                    run.retry?.();
                    focusRow();
                  }}
                  className="h-10 shrink-0 rounded-lg border border-input px-3 font-medium transition-colors hover:bg-accent sm:h-8"
                >
                  Retry
                </button>
              )}
            </div>
          )}
          {target && !run && (
            // Names the row these buttons act on. The row itself is already read out when it is selected.
            <div aria-hidden className="flex text-muted-foreground">
              <MiddleCut text={target.name} />
            </div>
          )}
          {!target && (
            <p id={`${baseId}-reason`} className="text-muted-foreground">
              {emptyReason}
            </p>
          )}
        </div>

        {target && primary && !run?.retry && (
          <button
            type="button"
            onClick={() => runDirectly(primary, primary)}
            className="hidden h-8 max-w-48 shrink-0 items-center gap-2 rounded-lg px-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:flex"
          >
            <span className="truncate">{primary.label}</span>
            <Keys keys={keysOf(primary)!} mac={mac} />
          </button>
        )}
        <button
          {...pop.triggerProps}
          onClick={onTriggerClick}
          disabled={!target}
          aria-haspopup="dialog"
          aria-describedby={target ? undefined : `${baseId}-reason`}
          aria-keyshortcuts={ariaKeys(openShortcut, mac)}
          className="flex h-10 shrink-0 items-center gap-2 rounded-lg border border-input px-3 font-medium transition-colors enabled:hover:bg-accent disabled:text-muted-foreground disabled:opacity-60 aria-expanded:bg-accent sm:h-8 sm:pr-1.5 sm:[@media(pointer:coarse)]:pr-3"
        >
          Actions
          <Keys keys={openShortcut} mac={mac} />
        </button>
      </footer>

      <div
        {...pop.panelProps}
        role="dialog"
        aria-label={`Actions for ${target?.name ?? "no row"}`}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className={cn(
          popoverClass,
          "w-85 duration-100 outline-none",
          "max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:w-full max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)]",
        )}
      >
        <div className="flex h-11 items-center gap-1 border-b border-border px-3.5 font-medium sm:h-10">
          {top && (
            <button type="button" aria-label="Back" onClick={back} className="-ml-2.5 grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:-outline-offset-2 sm:size-7">
              <CaretRightIcon aria-hidden className="size-3.5 rotate-180" />
            </button>
          )}
          <MiddleCut text={target?.name ?? ""} />
          {top && <span className="max-w-[45%] shrink-0 truncate pl-2 text-xs font-normal text-muted-foreground">{top.action.label}</span>}
        </div>

        <div className="flex items-center gap-2.5 border-b border-border px-3.5 transition-colors focus-within:border-ring">
          {!confirming && <MagnifyingGlassIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
          <input
            ref={inputRef}
            value={query}
            readOnly={Boolean(confirming)}
            onChange={(event) => {
              setQuery(event.target.value);
              setCursor(0);
              bodyRef.current?.scrollTo({ top: 0 });
            }}
            role="combobox"
            aria-expanded
            aria-autocomplete="list"
            aria-controls={`${baseId}-list`}
            aria-activedescendant={shown.length ? `${baseId}-${active}` : undefined}
            aria-describedby={confirming ? `${baseId}-consequence` : undefined}
            aria-label={fieldLabel}
            placeholder={fieldLabel}
            autoComplete="off"
            spellCheck={false}
            className={cn("h-11 min-w-0 flex-1 bg-transparent text-base text-ellipsis outline-none placeholder:text-muted-foreground sm:h-10 sm:text-[13px]", confirming && "font-medium placeholder:text-foreground")}
          />
          {loading && (
            <span role="status" className="shrink-0 transition-opacity delay-150 duration-100 starting:opacity-0">
              <CircleNotchIcon aria-label="Loading" className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" />
            </span>
          )}
        </div>

        <div
          ref={bodyRef}
          // Keeps the focus in the field when someone presses a row.
          onMouseDown={(event) => event.preventDefault()}
          style={{ maxHeight: size.max, height: size.height }}
          className={cn("scroll-py-1.5 overflow-y-auto overscroll-contain p-1.5", actions.some((action) => action.submenu || action.destructive) ? "min-h-46" : "min-h-26")}
        >
          {confirming && (
            <p id={`${baseId}-consequence`} className="px-2 pt-1.5 pb-2.5 text-pretty text-muted-foreground">
              {confirming.consequence}
            </p>
          )}
          <div id={`${baseId}-list`} role="listbox" aria-label={top ? top.action.label : "Actions"} aria-busy={loading}>
            {sections.map((section) => (
              <div key={section.apart ? "apart" : section.name} role="group" aria-label={section.name || undefined} className={cn(section.apart && "mt-1 border-t border-border pt-1")}>
                {section.name && (
                  <p aria-hidden className="truncate px-2 pt-2 pb-1 text-xs text-muted-foreground">
                    {section.name}
                  </p>
                )}
                {section.items.map((action) => {
                  const index = shown.indexOf(action);
                  const keys = confirming ? undefined : keysOf(action);
                  const danger = action.destructive || (confirming && action.id === "confirm");
                  return (
                    <div
                      key={action.id}
                      id={`${baseId}-${index}`}
                      data-index={index}
                      role="option"
                      aria-selected={index === active}
                      aria-disabled={action.disabledReason ? true : undefined}
                      aria-keyshortcuts={keys && !action.disabledReason ? ariaKeys(keys, mac) : undefined}
                      onPointerMove={(event) => onOptionPointerMove(event, index)}
                      onClick={() => choose(action)}
                      className={cn(
                        "flex h-11 cursor-default items-center gap-3 rounded-md px-2 select-none sm:h-9 sm:[@media(pointer:coarse)]:h-11",
                        index === active && "bg-accent",
                        danger && "text-destructive",
                        action.disabledReason && "text-muted-foreground",
                      )}
                    >
                      <span title={action.label} className="min-w-0 flex-1 truncate">
                        {action.label}
                      </span>
                      {action.disabledReason ? (
                        <span title={action.disabledReason} className="max-w-[55%] shrink-0 truncate text-xs">
                          {action.disabledReason}
                        </span>
                      ) : (
                        keys && <Keys keys={keys} mac={mac} />
                      )}
                      {action.submenu && !action.disabledReason && <CaretRightIcon aria-label="Opens a list" className="size-3.5 shrink-0 text-muted-foreground" />}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div aria-live="polite">
            {top?.state === "failed" ? (
              <Notice text={top.error ?? ""} button="Try again" onClick={reload} mac={mac} />
            ) : shown.length > 0 || loading ? null : search ? (
              <Notice text={`No action matches \u201C${query.trim()}\u201D`} button="Clear search" onClick={clear} mac={mac} />
            ) : (
              <p className="px-2 py-6 text-center text-muted-foreground">Nothing to choose from here.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Notice({ text, button, onClick, mac }: { text: string; button: string; onClick: () => void; mac: boolean }) {
  return (
    <div className="grid justify-items-center gap-2 px-2 py-3 text-center">
      <p className="line-clamp-2 max-w-full font-medium wrap-anywhere">{text}</p>
      <button type="button" onClick={onClick} className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 transition-colors hover:bg-accent sm:h-8">
        {button}
        <Keys keys="enter" mac={mac} />
      </button>
    </div>
  );
}
