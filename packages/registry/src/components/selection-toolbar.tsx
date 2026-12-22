"use client";

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowLeftIcon, CircleNotchIcon, CodeIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { popoverClass } from "@/hooks/use-anchored-popover";
import { cn } from "@/lib/utils";

export type Mark = "bold" | "italic" | "underline" | "code";
export type FormatAction = Mark | "link";
/** A stretch of text that looks the same from end to end. Line breaks are "\n". */
export type TextRun = { text: string; marks?: Mark[]; href?: string };

export type SelectionToolbarProps = {
  value: TextRun[];
  onValueChange: (value: TextRun[]) => void;
  /** Names the text for assistive tech, for example "Message". */
  label: string;
  /** What the bar offers, in this order. */
  actions?: FormatAction[];
  /** Runs before a link is saved. Throw an Error to show its message in the bar. */
  onCheckLink?: (href: string) => Promise<void>;
  onOpenChange?: (open: boolean) => void;
  /** Shows the text without the bar. */
  readOnly?: boolean;
  className?: string;
};

type Span = { start: number; end: number };
type Moment = { runs: TextRun[]; span: Span | null };
type State = "on" | "off" | "mixed";

const GAP = 8;
const SETTLE = 150;
const everyAction: FormatAction[] = ["bold", "italic", "underline", "code", "link"];

const actionInfo: Record<FormatAction, { label: string; key: string; face: ReactNode }> = {
  bold: { label: "Bold", key: "b", face: <span className="font-bold">B</span> },
  italic: { label: "Italic", key: "i", face: <span className="font-medium italic">I</span> },
  underline: { label: "Underline", key: "u", face: <span className="underline underline-offset-2">U</span> },
  code: { label: "Code", key: "e", face: <CodeIcon aria-hidden weight="bold" className="size-4" /> },
  link: { label: "Link", key: "k", face: "Link" },
};

/** How each mark is written into the text. The first one ends up innermost. */
const markTags: [Mark, string, string][] = [
  ["code", "code", "rounded-sm bg-secondary px-1 py-0.5 font-mono text-[0.92em]"],
  ["bold", "strong", "font-semibold"],
  ["italic", "em", "italic"],
  ["underline", "u", "underline decoration-2 underline-offset-2"],
];

/* Runs */

const textOf = (runs: TextRun[]) => runs.map((run) => run.text).join("");
const look = (run: TextRun) => JSON.stringify([run.marks, run.href]);

/** Drops empty runs, joins neighbours that look the same and keeps marks in one order. */
function tidy(runs: TextRun[]): TextRun[] {
  const result: TextRun[] = [];
  for (const { text, marks = [], href } of runs) {
    if (!text) continue;
    const ordered = markTags.map(([mark]) => mark).filter((mark) => marks.includes(mark));
    const run: TextRun = { text, ...(ordered.length > 0 && { marks: ordered }), ...(href && { href }) };
    const last = result.at(-1);
    if (last && look(last) === look(run)) last.text += text;
    else result.push(run);
  }
  return result;
}

const same = (a: TextRun[], b: TextRun[]) => JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));

/** Splits the runs at the edges of the span and changes only what is inside. */
function restyle(runs: TextRun[], span: Span, change: (run: TextRun) => TextRun): TextRun[] {
  let at = 0;
  return tidy(
    runs.flatMap((run) => {
      const from = Math.max(0, span.start - at);
      const to = Math.min(run.text.length, span.end - at);
      at += run.text.length;
      if (from >= to) return [run];
      return [{ ...run, text: run.text.slice(0, from) }, change({ ...run, text: run.text.slice(from, to) }), { ...run, text: run.text.slice(to) }];
    }),
  );
}

/** The selected words. Spaces between them have no say in whether a mark is on. */
function wordsIn(runs: TextRun[], span: Span): TextRun[] {
  const found: TextRun[] = [];
  restyle(runs, span, (run) => {
    if (run.text.trim()) found.push(run);
    return run;
  });
  return found;
}

const has = (run: TextRun, action: FormatAction) => (action === "link" ? Boolean(run.href) : Boolean(run.marks?.includes(action)));

function stateOf(words: TextRun[], action: FormatAction): State {
  const count = words.filter((run) => has(run, action)).length;
  return count === 0 ? "off" : count === words.length ? "on" : "mixed";
}

/** Leaves out spaces at either end, which a double-click likes to include. Null when nothing is left. */
function trimmed(runs: TextRun[], span: Span | null): Span | null {
  if (!span) return null;
  const text = textOf(runs).slice(span.start, span.end);
  if (!text.trim()) return null;
  return { start: span.start + text.length - text.trimStart().length, end: span.end - text.length + text.trimEnd().length };
}

/** A web or mail address, with https:// added when it was left out. Null when it is neither. */
function cleanUrl(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const full = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(full);
    if (url.protocol === "mailto:") return /^\S+@\S+\.\S+$/.test(url.pathname) ? full : null;
    return /^https?:$/.test(url.protocol) && /[^.]\.[^.]/.test(url.hostname) ? full : null;
  } catch {
    return null;
  }
}

/* The text on the page */

const isLeaf = (node: Node) => node.nodeType === Node.TEXT_NODE || node.nodeName === "BR";
const leafText = (node: Node) => (node.nodeName === "BR" ? "\n" : (node.textContent ?? ""));

function leavesOf(root: Node): Node[] {
  const walker = document.createTreeWalker(root);
  const leaves: Node[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (isLeaf(node)) leaves.push(node);
  return leaves;
}

function writeRuns(root: HTMLElement, runs: TextRun[]) {
  const parts: Node[] = [];
  let link: HTMLAnchorElement | null = null;
  for (const run of tidy(runs)) {
    let node: Node = document.createTextNode(run.text);
    for (const [mark, tag, className] of markTags) {
      if (!run.marks?.includes(mark)) continue;
      const element = document.createElement(tag);
      element.className = className;
      element.dataset.mark = mark;
      element.append(node);
      node = element;
    }
    if (!run.href) {
      link = null;
      parts.push(node);
      continue;
    }
    if (!link || link.dataset.href !== run.href) {
      link = document.createElement("a");
      link.className = "underline decoration-muted-foreground decoration-dotted underline-offset-4";
      link.dataset.href = run.href;
      const safe = cleanUrl(run.href);
      if (safe) link.href = safe;
      parts.push(link);
    }
    link.append(node);
  }
  root.replaceChildren(...parts);
}

function readRuns(root: HTMLElement): TextRun[] {
  return tidy(
    leavesOf(root).map((leaf) => {
      const parent = leaf.parentElement;
      return {
        text: leafText(leaf),
        marks: markTags.map(([mark]) => mark).filter((mark) => parent?.closest(`[data-mark=${mark}]`)),
        href: parent?.closest<HTMLElement>("[data-href]")?.dataset.href,
      };
    }),
  );
}

/** Where the selection sits, counted in characters. Null when it is not in this text. */
function readSpan(root: HTMLElement): Span | null {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const count = (node: Node, offset: number) => {
    const before = document.createRange();
    before.selectNodeContents(root);
    before.setEnd(node, offset);
    return leavesOf(before.cloneContents()).map(leafText).join("").length;
  };
  return { start: count(range.startContainer, range.startOffset), end: count(range.endContainer, range.endOffset) };
}

function rangeOf(root: HTMLElement, { start, end }: Span): Range {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(false);
  let at = 0;
  let started = false;
  for (const leaf of leavesOf(root)) {
    const length = leafText(leaf).length;
    const place = (offset: number): [Node, number] => {
      if (leaf.nodeType === Node.TEXT_NODE) return [leaf, offset];
      const parent = leaf.parentNode!;
      return [parent, [...parent.childNodes].indexOf(leaf as ChildNode) + offset];
    };
    // A selection starts at the head of a run, not at the tail of the one before it.
    if (!started && (start < at + length || (start === end && start === at + length))) {
      range.setStart(...place(start - at));
      started = true;
    }
    if (started && end <= at + length) {
      range.setEnd(...place(end - at));
      break;
    }
    at += length;
  }
  return range;
}

/** Selects characters in an editable text and gives it the focus. */
export function selectText(root: HTMLElement, start: number, end: number) {
  const range = rangeOf(root, { start, end });
  root.focus({ preventScroll: true });
  document.getSelection()?.setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
}

const isMac = () => /Mac|iP/.test(navigator.platform);

export function SelectionToolbar({ value, onValueChange, label, actions = everyAction, onCheckLink, onOpenChange, readOnly = false, className }: SelectionToolbarProps) {
  const id = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [span, setSpan] = useState<Span>({ start: 0, end: 0 });
  const [cursor, setCursor] = useState(0);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [marked, setMarked] = useState<{ left: number; top: number; width: number; height: number }[]>([]);
  const [said, setSaid] = useState("");

  /** What the page shows now. Typing gets here before the parent hears of it. */
  const shown = useRef<TextRun[]>([]);
  const pending = useRef<Span | null>(null);
  const before = useRef<Span | null>(null);
  const past = useRef<Moment[]>([]);
  const future = useRef<Moment[]>([]);
  const typedAt = useRef(0);
  /** The selection Escape closed the bar on. It stays closed until that changes. */
  const dismissed = useRef<Span | null>(null);
  const entering = useRef(false);
  const attempt = useRef(0);
  const latest = useRef({ onValueChange, onOpenChange });

  useLayoutEffect(() => {
    latest.current = { onValueChange, onOpenChange };
  });

  // The browser edits the text itself, so spelling, dictation and input methods keep working.
  // It is written again only when the value differs from what is already there.
  useLayoutEffect(() => {
    const root = textRef.current;
    if (!root) return;
    const target = pending.current ?? (document.activeElement === root ? readSpan(root) : null);
    pending.current = null;
    if (same(value, shown.current)) return;
    writeRuns(root, value);
    shown.current = value;
    if (!target) return;
    const active = document.activeElement;
    selectText(root, target.start, target.end);
    if (active instanceof HTMLElement && barRef.current?.contains(active)) active.focus({ preventScroll: true });
  }, [value]);

  function close() {
    attempt.current += 1;
    setOpen(false);
  }

  function show(next: Span) {
    dismissed.current = null;
    setSpan(next);
    setLinking(false);
    setOpen(true);
  }

  /** Undo and redo. The browser forgets its own history when the text is written again. */
  function step(from: Moment[], to: Moment[]) {
    const root = textRef.current;
    const moment = from.pop();
    if (!root || !moment) return;
    to.push({ runs: shown.current, span: readSpan(root) });
    typedAt.current = 0;
    pending.current = moment.span;
    latest.current.onValueChange(moment.runs);
  }

  useEffect(() => {
    const root = textRef.current;
    if (!root || readOnly) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pressing = false;
    const inBar = (target: EventTarget | null) => target instanceof Node && Boolean(barRef.current?.contains(target));

    const settle = () => {
      if (inBar(document.activeElement)) return;
      const next = readSpan(root);
      if (!next || !trimmed(shown.current, next)) {
        dismissed.current = null;
        close();
      } else if (dismissed.current?.start !== next.start || dismissed.current?.end !== next.end) show(next);
    };
    const settleIn = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(settle, ms);
    };
    const leave = () => {
      dismissed.current = null;
      close();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (inBar(event.target)) return;
      clearTimeout(timer);
      pressing = event.target instanceof Node && root.contains(event.target);
      leave();
    };
    const onPointerEnd = () => {
      if (!pressing) return;
      pressing = false;
      settleIn(0);
    };
    const onSelectionChange = () => {
      if (!pressing && !inBar(document.activeElement)) settleIn(document.getSelection()?.isCollapsed ? 0 : SETTLE);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target === root) {
        if (!pressing) settleIn(SETTLE);
      } else if (!inBar(event.target)) leave();
    };
    const onBeforeInput = (event: InputEvent) => {
      if (event.inputType === "historyUndo" || event.inputType === "historyRedo") {
        event.preventDefault();
        if (event.inputType === "historyUndo") step(past.current, future.current);
        else step(future.current, past.current);
      } else before.current = readSpan(root);
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerEnd, true);
    document.addEventListener("pointercancel", onPointerEnd, true);
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("focusin", onFocusIn);
    root.addEventListener("beforeinput", onBeforeInput);
    return () => {
      clearTimeout(timer);
      close();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerEnd, true);
      document.removeEventListener("pointercancel", onPointerEnd, true);
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("beforeinput", onBeforeInput);
    };
  }, [readOnly]);

  /** Sits over the first selected line, never over the middle of a tall selection. */
  const place = useCallback(() => {
    const root = textRef.current;
    const bar = barRef.current;
    const frame = frameRef.current;
    if (!root || !bar || !frame) return;
    const rects = [...rangeOf(root, span).getClientRects()].filter((rect) => rect.width > 1);
    const first = rects[0];
    if (!first) return;

    if (linking) {
      const box = frame.getBoundingClientRect();
      setMarked(rects.map((rect) => ({ left: rect.left - box.left - frame.clientLeft, top: rect.top - box.top - frame.clientTop, width: rect.width, height: rect.height })));
    }

    const { offsetWidth: width, offsetHeight: height } = bar;
    if (window.matchMedia("(pointer: coarse)").matches) {
      // The phone puts its own menu next to the selection, so this one docks above the keyboard.
      const view = window.visualViewport;
      bar.style.left = `${(window.innerWidth - width) / 2}px`;
      bar.style.top = `${(view ? view.offsetTop + view.height : window.innerHeight) - height - GAP}px`;
      bar.dataset.side = "top";
      return;
    }
    const middle = first.top + first.height / 2;
    const line = rects.filter((rect) => rect.top < middle && rect.bottom > middle);
    const centre = (Math.min(...line.map((rect) => rect.left)) + Math.max(...line.map((rect) => rect.right))) / 2;
    // The highlight fills the whole line height, which is taller than the letters measured here.
    const leading = Math.max(0, (parseFloat(getComputedStyle(root).lineHeight) - first.height) / 2) || 0;
    const above = Math.min(...line.map((rect) => rect.top)) - leading - GAP - height;
    const below = Math.max(...rects.map((rect) => rect.bottom)) + leading + GAP;
    const fitsAbove = above >= GAP;
    const top = fitsAbove ? above : Math.min(below, window.innerHeight - height - GAP);
    bar.style.left = `${Math.max(GAP, Math.min(centre - width / 2, window.innerWidth - width - GAP))}px`;
    bar.style.top = `${top}px`;
    bar.dataset.side = fitsAbove ? "top" : "bottom";
  }, [span, linking]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const visible = bar.matches(":popover-open");
    if (open && !visible) bar.showPopover();
    if (!open && visible) bar.hidePopover();
    if (!open) return;
    place();
    if (!entering.current) return;
    entering.current = false;
    (bar.querySelector<HTMLElement>("button[tabindex='0']") ?? bar.querySelector("button"))?.focus({ preventScroll: true });
  }, [open, place, error, value]);

  useLayoutEffect(() => {
    if (!open || !linking) return;
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, [open, linking]);

  useEffect(() => {
    latest.current.onOpenChange?.(open);
    if (!open) return;
    const view = window.visualViewport;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { capture: true, passive: true });
    view?.addEventListener("resize", place);
    view?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, { capture: true });
      view?.removeEventListener("resize", place);
      view?.removeEventListener("scroll", place);
    };
  }, [open, place]);

  function onInput() {
    const root = textRef.current;
    if (!root) return;
    const runs = readRuns(root);
    // One undo step per burst of typing, not one per letter.
    if (Date.now() - typedAt.current > 800) past.current.push({ runs: shown.current, span: before.current });
    typedAt.current = Date.now();
    future.current = [];
    shown.current = runs;
    onValueChange(runs);
  }

  function commit(runs: TextRun[], selected: Span) {
    if (same(runs, shown.current)) return;
    past.current.push({ runs: shown.current, span: selected });
    future.current = [];
    typedAt.current = 0;
    pending.current = selected;
    onValueChange(runs);
  }

  function announce(what: string, target: Span) {
    const text = textOf(shown.current).slice(target.start, target.end);
    setSaid(`${what}: ${text.length > 40 ? `${text.slice(0, 40)}...` : text}`);
  }

  /** The selection as it is this moment, in case a key was pressed before the bar caught up. */
  const selected = () => (textRef.current && readSpan(textRef.current)) ?? span;

  function toggle(mark: Mark) {
    const runs = shown.current;
    const whole = selected();
    const target = trimmed(runs, whole);
    if (!target) return;
    // Part of it on counts as off: the first press finishes the job, the second clears it.
    const add = stateOf(wordsIn(runs, target), mark) !== "on";
    commit(
      restyle(runs, target, (run) => ({ ...run, marks: [...(run.marks ?? []).filter((other) => other !== mark), ...(add ? [mark] : [])] })),
      whole,
    );
    announce(`${actionInfo[mark].label} ${add ? "on" : "off"}`, target);
  }

  function startLink() {
    const whole = selected();
    const target = trimmed(shown.current, whole);
    if (!target) return;
    const links = new Set(wordsIn(shown.current, target).map((run) => run.href));
    show(whole);
    setUrl(links.size === 1 ? ([...links][0] ?? "") : "");
    setError(null);
    setBusy(false);
    setLinking(true);
  }

  function endLink() {
    attempt.current += 1;
    setLinking(false);
    if (textRef.current) selectText(textRef.current, span.start, span.end);
  }

  function setLink(href: string | undefined) {
    const target = trimmed(shown.current, span);
    endLink();
    if (!target) return;
    commit(
      restyle(shown.current, target, (run) => ({ ...run, href })),
      span,
    );
    announce(href ? "Link added" : "Link removed", target);
  }

  async function saveLink(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const href = cleanUrl(url);
    if (!href) {
      setError("Enter a full web address, like example.com/page.");
      inputRef.current?.focus();
      return;
    }
    if (onCheckLink) {
      const mine = ++attempt.current;
      setBusy(true);
      setError(null);
      let problem: string | null = null;
      try {
        await onCheckLink(href);
      } catch (cause) {
        problem = cause instanceof Error ? cause.message : "The link could not be saved. Try again.";
      }
      // Closed while waiting: the answer no longer matters.
      if (mine !== attempt.current) return;
      setBusy(false);
      if (problem) {
        setError(problem);
        inputRef.current?.focus();
        return;
      }
    }
    setLink(href);
  }

  const run = (action: FormatAction) => (action === "link" ? startLink() : toggle(action));

  /** Shared by the text and the buttons. True when the key was one of ours. */
  function onShortcut(event: KeyboardEvent): boolean {
    if (event.altKey || !(isMac() ? event.metaKey : event.ctrlKey)) return false;
    const key = event.key.toLowerCase();
    const action = event.shiftKey ? undefined : actions.find((item) => actionInfo[item].key === key);
    if (action) run(action);
    else if (key === "z" && !event.shiftKey) step(past.current, future.current);
    else if (key === "y" || key === "z") step(future.current, past.current);
    else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  function dismiss(event: KeyboardEvent) {
    event.preventDefault();
    event.stopPropagation();
    dismissed.current = span;
    if (textRef.current && document.activeElement !== textRef.current) selectText(textRef.current, span.start, span.end);
    close();
  }

  function onTextKeyDown(event: KeyboardEvent) {
    if (readOnly || event.nativeEvent.isComposing || onShortcut(event)) return;
    if (event.key === "Escape" && open) dismiss(event);
    else if (event.key === "F10" && event.altKey) {
      event.preventDefault();
      const whole = selected();
      if (!trimmed(shown.current, whole)) return;
      entering.current = true;
      show({ ...whole });
    }
  }

  function onBarKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (onShortcut(event)) return;
    if (event.key === "Escape") return dismiss(event);
    const last = actions.length - 1;
    const moves: Record<string, number> = { ArrowRight: active === last ? 0 : active + 1, ArrowLeft: active === 0 ? last : active - 1, Home: 0, End: last };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setCursor(next);
    event.currentTarget.querySelectorAll("button")[next]?.focus();
  }

  const active = Math.min(cursor, actions.length - 1);
  const words = wordsIn(value, span);
  const modifier = open && isMac() ? "Cmd" : "Ctrl";
  const several = actions.length > 1;

  return (
    <div
      ref={frameRef}
      data-slot="selection-toolbar"
      className={cn("relative w-full min-w-0 rounded-lg border border-input bg-card text-base leading-7 transition-colors focus-within:border-ring sm:text-sm sm:leading-6", readOnly && "border-border bg-transparent", className)}
    >
      {open && linking && (
        // The browser drops its highlight when the address field takes the focus.
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-25">
          {marked.map((rect, index) => (
            <span key={index} className="absolute rounded-sm bg-brand" style={rect} />
          ))}
        </div>
      )}

      <div
        ref={textRef}
        {...(!readOnly && { role: "textbox", "aria-multiline": true, "aria-label": label, "aria-describedby": `${id}-hint` })}
        contentEditable={readOnly ? false : "plaintext-only"}
        suppressContentEditableWarning
        onInput={onInput}
        onKeyDown={onTextKeyDown}
        className="relative min-h-11 px-3.5 py-2.5 wrap-anywhere whitespace-pre-wrap outline-none"
      />

      {!readOnly && (
        <>
          <p id={`${id}-hint`} className="sr-only">
            Select words to format them. Alt+F10 moves to the formatting bar.
          </p>
          <p role="status" className="sr-only">
            {said}
          </p>

          <div
            ref={barRef}
            popover="manual"
            role={several && !linking ? "toolbar" : "group"}
            aria-label={linking ? "Edit link" : "Formatting"}
            // A press must not take the focus, or the selection goes with it.
            onMouseDown={(event) => !(event.target instanceof HTMLInputElement) && event.preventDefault()}
            className={cn(
              popoverClass,
              "group/bar p-1 text-[13px] leading-5 font-normal",
              linking && "w-96 max-w-[calc(100vw-1rem)]",
              (several || linking) && "pointer-coarse:w-[calc(100vw-1rem)] pointer-coarse:max-w-md",
            )}
          >
            {linking ? (
              <form
                noValidate
                onSubmit={(event) => void saveLink(event)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  endLink();
                }}
                aria-busy={busy || undefined}
                className="grid gap-1"
              >
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Back to formatting" onClick={endLink} className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:-outline-offset-2 pointer-coarse:size-11">
                    <ArrowLeftIcon aria-hidden className="size-4" />
                  </button>
                  <input
                    ref={inputRef}
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Web address"
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                    placeholder="example.com/page"
                    value={url}
                    readOnly={busy}
                    onChange={(event) => {
                      setUrl(event.target.value);
                      setError(null);
                    }}
                    className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-base text-ellipsis outline-none placeholder:text-muted-foreground read-only:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring aria-invalid:border-destructive sm:text-[13px] pointer-coarse:h-11 pointer-coarse:text-base"
                  />
                  {words.some((item) => item.href) && (
                    <button type="button" disabled={busy} onClick={() => setLink(undefined)} className="h-8 shrink-0 rounded-md px-2 font-medium text-muted-foreground transition-colors enabled:hover:bg-accent enabled:hover:text-foreground focus-visible:-outline-offset-2 disabled:opacity-60 pointer-coarse:h-11">
                      Remove
                    </button>
                  )}
                  <button
                    type="submit"
                    aria-label={busy ? "Saving link" : "Save link"}
                    aria-disabled={busy || undefined}
                    className="grid h-8 w-14 shrink-0 place-items-center rounded-md bg-primary font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:-outline-offset-4 focus-visible:outline-primary-foreground aria-disabled:opacity-60 pointer-coarse:h-11"
                  >
                    {busy ? <CircleNotchIcon aria-hidden className="size-4 animate-spin" /> : "Save"}
                  </button>
                </div>
                {error && (
                  // On the far side from the text, so the field stays put when a message arrives.
                  <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 px-2 py-1 text-xs text-destructive group-data-[side=top]/bar:order-first">
                    <WarningCircleIcon aria-hidden weight="fill" className="mt-px size-3.5 shrink-0" />
                    <span className="min-w-0 wrap-anywhere">{error}</span>
                  </p>
                )}
              </form>
            ) : (
              <div onKeyDown={onBarKeyDown} className="flex items-center gap-0.5">
                {actions.map((action, index) => {
                  const state = stateOf(words, action);
                  const info = actionInfo[action];
                  return (
                    <Fragment key={action}>
                      {action === "link" && index > 0 && <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-input" />}
                      <button
                        type="button"
                        aria-label={info.label}
                        aria-pressed={state === "mixed" ? "mixed" : state === "on"}
                        title={`${info.label}${state === "mixed" ? ", on part of the selection" : ""} (${modifier}+${info.key.toUpperCase()})`}
                        tabIndex={index === active ? 0 : -1}
                        onFocus={() => setCursor(index)}
                        onClick={() => run(action)}
                        className={cn(
                          "grid h-8 min-w-8 place-items-center rounded-md border border-transparent px-1.5 transition-colors hover:bg-accent focus-visible:-outline-offset-2 pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:flex-1",
                          action === "link" && "px-2 font-medium",
                          state === "on" && "bg-brand-soft text-brand hover:bg-brand-soft",
                          state === "mixed" && "border-dashed border-brand",
                        )}
                      >
                        {info.face}
                      </button>
                    </Fragment>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
