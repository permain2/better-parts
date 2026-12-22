"use client";

import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { ArrowUpIcon, BellIcon, CircleNotchIcon, FileTextIcon, UsersThreeIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { popoverClass } from "@/hooks/use-anchored-popover";
import { cn } from "@/lib/utils";

export type MentionKind = "person" | "team" | "file";

/** What is saved in the text. The id is the link, the name is only what people read. */
export type Mention = { id: string; kind: MentionKind; name: string };

/** Running text with mentions in it, in reading order. */
export type MentionValue = (string | Mention)[];

export type Mentionable = Mention & {
  /** What separates two of the same name: a role, a team, a folder. Never cut. */
  detail: string;
  /** Other names people type. The one that matched is shown beside the real name. */
  nicknames?: string[];
  handle?: string;
  /** What happens after the pick, for example "Alerts 14 people". */
  effect: string;
  /** `blocked` marks someone the mention will not reach. */
  reach: "alerts" | "silent" | "blocked";
};

export type MentionPickerProps = {
  /** Names the field for assistive tech, for example "Comment". */
  label: string;
  value: MentionValue;
  onValueChange: (value: MentionValue) => void;
  /** People, teams and files, best suggestions first. Filtered here by name, nickname and handle. */
  items: Mentionable[];
  /** Adds a Send button and sends on Enter. Clear `value` when it is sent. */
  onSubmit?: (value: MentionValue) => void;
  /** The words after the @, or null when the list closes. For remote search, set `loading` in the same call. */
  onQueryChange?: (query: string | null) => void;
  /** Keeps the last rows in view but does not let anyone pick them. */
  loading?: boolean;
  /** Says what went wrong. Typing still works. */
  error?: string;
  onRetry?: () => void;
  placeholder?: string;
  className?: string;
};

type Row = { item: Mentionable; score: number; alias?: string; from: number };
type Found = { node: Text; at: number; end: number; text: string };

const EDGE = 8;
const GAP = 6;
const WIDTH = 320;
/** Six rows, then a seventh cut through its name so the list plainly scrolls. */
const TALLEST = 311;
const ROOM = 200;

const chipClass = "rounded-sm bg-secondary box-decoration-clone px-1 py-0.5 font-medium text-secondary-foreground";
const fieldChipClass = `${chipClass} cursor-default transition-colors selection:bg-transparent data-selected:bg-brand data-selected:text-brand-foreground`;

/** Lower case without accents. Keeps the length, so positions still fit the original. */
const fold = (text: string) => text.split("").map((unit) => unit.normalize("NFD").charAt(0).toLowerCase()).join("");

/** Position of the first word that starts with the query, or -1. */
function wordStart(text: string, needle: string) {
  const hay = fold(text);
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + 1)) {
    if (at === 0 || /[\s\-_./(]/.test(hay.charAt(at - 1))) return at;
  }
  return -1;
}

/** Best match first. On a tie, someone the mention reaches comes before someone it does not. */
function rank(items: Mentionable[], query: string): Row[] {
  const needle = fold(query.trim());
  if (!needle) return items.map((item) => ({ item, score: 0, from: -1 }));
  return items
    .flatMap((item): Row[] => {
      const penalty = item.reach === "blocked" ? 0.5 : 0;
      const rows: Row[] = [];
      const inName = wordStart(item.name, needle);
      if (inName !== -1) rows.push({ item, from: inName, score: (inName === 0 ? 1 : 2) + penalty });
      for (const alias of [...(item.nicknames ?? []), ...(item.handle ? [`@${item.handle}`] : [])]) {
        const bare = alias.replace(/^@/, "");
        const from = wordStart(bare, needle);
        if (from !== -1) rows.push({ item, alias, from: from + alias.length - bare.length, score: (fold(bare) === needle ? 0 : from === 0 ? 1 : 2) + penalty });
      }
      return rows.sort((a, b) => a.score - b.score).slice(0, 1);
    })
    .sort((a, b) => a.score - b.score);
}

/** Reads the field back into text and mentions. */
function read(root: Node, parts: MentionValue = []): MentionValue {
  const add = (text: string) => {
    if (!text) return;
    const previous = parts.at(-1);
    if (typeof previous === "string") parts[parts.length - 1] = previous + text;
    else parts.push(text);
  };
  for (const node of root.childNodes) {
    if (node instanceof Text) add(node.data.replace(/\u00a0/g, " "));
    else if (node instanceof HTMLElement) {
      const { mention, kind, name } = node.dataset;
      if (mention && name) parts.push({ id: mention, kind: kind as MentionKind, name });
      else if (node.tagName === "BR") add("\n");
      else {
        if (parts.length) add("\n");
        read(node, parts);
      }
    }
  }
  return parts;
}

/** Browsers leave one line break behind in a field that has been emptied. */
const contentOf = (field: HTMLElement) => {
  const parts = read(field);
  return parts.length === 1 && parts[0] === "\n" ? [] : parts;
};

function trimmed(value: MentionValue): MentionValue {
  return value
    .map((part, index) => {
      if (typeof part !== "string") return part;
      const start = index === 0 ? part.trimStart() : part;
      return index === value.length - 1 ? start.trimEnd() : start;
    })
    .filter((part) => part !== "");
}

function makeChip({ id, kind, name }: Mention) {
  const chip = document.createElement("span");
  chip.contentEditable = "false";
  chip.dataset.mention = id;
  chip.dataset.kind = kind;
  chip.dataset.name = name;
  chip.className = fieldChipClass;
  chip.textContent = `@${name}`;
  return chip;
}

const chipsIn = (field: HTMLElement) => [...field.querySelectorAll<HTMLElement>("[data-mention]")];

/** The @ being typed. `live` is the query so far: the caret may move inside it without cutting it short. */
function findQuery(field: HTMLElement, live: string | null): Found | null {
  const selection = document.getSelection();
  const node = selection?.anchorNode;
  if (!selection?.isCollapsed || !(node instanceof Text) || !field.contains(node)) return null;
  const before = node.previousSibling instanceof Text ? node.previousSibling.data : "";
  // Only at the start of a word, so an email address never opens the list.
  const match = /(?:^|[\s(])@((?:[^\s@]+(?: [^\s@]*){0,2})?)$/.exec(before + node.data.slice(0, selection.anchorOffset));
  if (!match) return null;
  const typed = match[1] ?? "";
  const at = selection.anchorOffset - typed.length - 1;
  if (at < 0) return null;
  const text = live?.startsWith(typed) && node.data.startsWith(live, at + 1) ? live : typed;
  return { node, at, end: at + 1 + text.length, text };
}

/** The mention right before the caret. */
function chipBefore(field: HTMLElement): HTMLElement | null {
  const selection = document.getSelection();
  const anchor = selection?.anchorNode;
  if (!selection?.isCollapsed || !anchor || !field.contains(anchor)) return null;
  const inside = (anchor instanceof Element ? anchor : anchor.parentElement)?.closest<HTMLElement>("[data-mention]");
  if (inside) return inside;
  let node: Node | null = null;
  if (anchor === field) node = field.childNodes[selection.anchorOffset - 1] ?? null;
  else if (selection.anchorOffset === 0) node = anchor.previousSibling;
  while (node instanceof Text && node.data === "") node = node.previousSibling;
  return node instanceof HTMLElement && node.dataset.mention ? node : null;
}

/** The mention that is selected on its own. */
function chipSelected(field: HTMLElement): HTMLElement | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const chip = chipsIn(field).find((entry) => selection.containsNode(entry));
  return chip && selection.getRangeAt(0).toString() === chip.textContent ? chip : null;
}

function select(range: Range) {
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function selectChip(chip: HTMLElement) {
  const range = document.createRange();
  range.selectNode(chip);
  select(range);
}

function caretToEnd(field: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  select(range);
}

function Marked({ text, from, length }: { text: string; from: number; length: number }) {
  if (from < 0 || length === 0) return text;
  return (
    <>
      {text.slice(0, from)}
      <mark className="bg-transparent text-foreground underline decoration-brand decoration-2 underline-offset-[3px]">{text.slice(from, from + length)}</mark>
      {text.slice(from + length)}
    </>
  );
}

function Face({ item }: { item: Mentionable }) {
  const Icon = item.kind === "team" ? UsersThreeIcon : FileTextIcon;
  return (
    <span aria-hidden className={cn("grid size-7 shrink-0 place-items-center border border-border bg-card text-[11px] font-medium text-muted-foreground", item.kind === "person" ? "rounded-full" : "rounded-md")}>
      {item.kind === "person" ? item.name.split(/\s+/).map((word) => word.charAt(0)).slice(0, 2).join("") : <Icon className="size-4" />}
    </span>
  );
}

/** Shows saved text outside the field, with the same mentions. */
export function MentionText({ value }: { value: MentionValue }) {
  return value.map((part, index) =>
    typeof part === "string" ? (
      <Fragment key={index}>{part}</Fragment>
    ) : (
      <span key={index} className={chipClass}>
        {`@${part.name}`}
      </span>
    ),
  );
}

export function MentionPicker({
  label,
  value,
  onValueChange,
  items,
  onSubmit,
  onQueryChange,
  loading = false,
  error,
  onRetry,
  placeholder = "Write a comment, @ to mention",
  className,
}: MentionPickerProps) {
  const baseId = useId();
  const fieldRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** The same as `query`, readable between two renders. */
  const live = useRef<string | null>(null);
  /** After Escape the list stays away until a new @ is typed. */
  const dismissed = useRef(false);
  const lastPoint = useRef("");
  const [query, setQuery] = useState<string | null>(null);
  const [settled, setSettled] = useState("");
  const [cursor, setCursor] = useState(0);
  const [slow, setSlow] = useState(false);
  const [selectedName, setSelectedName] = useState("");

  // A second word that matches nobody means the sentence has moved on.
  const movedOn = query !== null && !loading && !error && /\s/.test(query) && rank(items, query).length === 0;
  const open = query !== null && !movedOn;
  // Rows follow the query only when they are fresh, and stay put while the list fades out.
  if (open && !loading && query !== settled) setSettled(query);
  const rows = rank(items, settled);
  const active = Math.min(cursor, rows.length - 1);
  const marked = settled.trim().length;
  const empty = trimmed(value).length === 0;

  // The browser owns the text while someone types. Write only what came from outside.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field || JSON.stringify(contentOf(field)) === JSON.stringify(value)) return;
    field.replaceChildren(...value.map((part) => (typeof part === "string" ? document.createTextNode(part) : makeChip(part))));
    if (document.activeElement === field) caretToEnd(field);
  }, [value]);

  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 300);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    const onSelectionChange = () => sync(false);
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  });

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!open) {
      if (panel.matches(":popover-open")) panel.hidePopover();
      return;
    }
    place();
    if (!panel.matches(":popover-open")) {
      lastPoint.current = "";
      panel.showPopover();
      panel.querySelector("[role=listbox]")?.scrollTo({ top: 0 });
    }
    const view = window.visualViewport;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { capture: true, passive: true });
    view?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, { capture: true });
      view?.removeEventListener("resize", place);
    };
  }, [open, query]);

  /** Hangs the list off the @ itself, on the side with room, and keeps that side while it is open. */
  function place() {
    const field = fieldRef.current;
    const panel = panelRef.current;
    const found = field && findQuery(field, live.current);
    if (!panel || !found) return;
    const range = document.createRange();
    range.setStart(found.node, found.at);
    range.setEnd(found.node, found.at + 1);
    const sign = range.getBoundingClientRect();
    const page = document.documentElement;
    const top = window.visualViewport?.offsetTop ?? 0;
    const bottom = top + (window.visualViewport?.height ?? window.innerHeight);
    const below = bottom - sign.bottom - GAP - EDGE;
    const above = sign.top - top - GAP - EDGE;
    if (!panel.matches(":popover-open")) panel.dataset.side = below >= ROOM || below >= above ? "bottom" : "top";
    const under = panel.dataset.side === "bottom";
    const width = Math.min(WIDTH, page.clientWidth - EDGE * 2);
    panel.style.width = `${width}px`;
    panel.style.left = `${Math.max(EDGE, Math.min(sign.left - EDGE, page.clientWidth - width - EDGE))}px`;
    panel.style.top = under ? `${sign.bottom + GAP}px` : "auto";
    panel.style.bottom = under ? "auto" : `${page.clientHeight - sign.top + GAP}px`;
    panel.style.setProperty("--room", `${Math.max(112, Math.min(TALLEST, under ? below : above))}px`);
  }

  function change(next: string | null) {
    if (next === live.current) return;
    live.current = next;
    setQuery(next);
    if (next !== null) setCursor(0);
    onQueryChange?.(next);
  }

  /** Typing may open the list. Moving the caret can only keep it or close it. */
  function sync(typed: boolean) {
    const field = fieldRef.current;
    if (!field) return;
    const selection = document.getSelection();
    for (const chip of chipsIn(field)) chip.toggleAttribute("data-selected", Boolean(selection && !selection.isCollapsed && selection.containsNode(chip)));
    setSelectedName(chipSelected(field)?.dataset.name ?? "");
    const found = findQuery(field, live.current);
    change(found && !dismissed.current && (typed || live.current !== null) ? found.text : null);
  }

  function emit() {
    if (fieldRef.current) onValueChange(contentOf(fieldRef.current));
  }

  function dismiss() {
    dismissed.current = true;
    change(null);
  }

  function pick(item: Mentionable) {
    const field = fieldRef.current;
    const found = field && findQuery(field, live.current);
    if (!found || loading || error) return;
    const rest = found.node.splitText(found.at);
    rest.data = rest.data.slice(found.end - found.at).replace(/^ ?/, " ");
    found.node.after(makeChip(item));
    document.getSelection()?.collapse(rest, 1);
    change(null);
    emit();
  }

  function removeChip(chip: HTMLElement) {
    const range = document.createRange();
    range.setStartBefore(chip);
    range.collapse(true);
    chip.remove();
    select(range);
    emit();
    sync(false);
  }

  function send() {
    const ready = trimmed(value);
    if (!onSubmit || ready.length === 0) return;
    dismissed.current = false;
    change(null);
    onSubmit(ready);
    fieldRef.current?.focus();
  }

  function startMention() {
    const field = fieldRef.current;
    if (!field) return;
    if (open) return dismiss();
    const inside = field.contains(document.getSelection()?.anchorNode ?? null);
    field.focus();
    if (!inside) caretToEnd(field);
    const range = document.getSelection()?.getRangeAt(0).cloneRange();
    range?.setStart(field, 0);
    dismissed.current = false;
    // Still the only way to type for someone and keep the browser's undo.
    document.execCommand("insertText", false, /[^\s(]$/.test(range?.toString() ?? "") ? " @" : "@");
  }

  function moveTo(index: number) {
    const next = (index + rows.length) % rows.length;
    setCursor(next);
    panelRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function onInput(event: FormEvent<HTMLDivElement>) {
    if ((event.nativeEvent as InputEvent).data?.includes("@")) dismissed.current = false;
    emit();
    sync(true);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const field = fieldRef.current;
    if (!field || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    const enter = key === "Enter" && !event.shiftKey;

    if (open) {
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        return dismiss();
      }
      if (error) {
        if (enter && onRetry) {
          event.preventDefault();
          return onRetry();
        }
      } else if (enter || (key === "Tab" && !event.shiftKey)) {
        const row = rows[active];
        if (loading || row) event.preventDefault();
        if (loading) return;
        if (row) return pick(row.item);
      } else if ((key === "ArrowDown" || key === "ArrowUp") && rows.length > 0) {
        event.preventDefault();
        return moveTo(active + (key === "ArrowDown" ? 1 : -1));
      }
    }

    if (key === "Backspace" || key === "Delete") {
      const selected = chipSelected(field);
      const previous = key === "Backspace" ? chipBefore(field) : null;
      if (!selected && !previous) return;
      event.preventDefault();
      if (selected) return removeChip(selected);
      if (previous) selectChip(previous);
      sync(false);
    } else if (enter && onSubmit) {
      event.preventDefault();
      send();
    }
  }

  function onFieldClick(event: MouseEvent<HTMLDivElement>) {
    const chip = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-mention]") : null;
    if (chip) selectChip(chip);
  }

  // A list that opens under a resting pointer must not take the highlight.
  function onRowMove(event: PointerEvent, index: number) {
    const point = `${event.clientX},${event.clientY}`;
    const moved = lastPoint.current !== "" && lastPoint.current !== point;
    lastPoint.current = point;
    if (moved && event.pointerType === "mouse" && index !== active) setCursor(index);
  }

  const keepFocus = (event: MouseEvent) => event.preventDefault();
  const showRows = !error && rows.length > 0;
  const announcement = !open
    ? selectedName && `Mention of ${selectedName} selected. Press Backspace to remove it.`
    : error || (loading ? "Searching" : `${rows.length} ${rows.length === 1 ? "match" : "matches"}`);

  return (
    <div data-slot="mention-picker" className={cn("relative w-full min-w-0 rounded-xl border border-input bg-card text-sm transition-colors focus-within:border-ring", className)}>
      <div className="relative">
        {value.length === 0 && (
          <p aria-hidden className="pointer-events-none absolute inset-x-0 top-0 truncate px-3.5 pt-3 text-base leading-6 text-muted-foreground sm:text-sm sm:leading-6">
            {placeholder}
          </p>
        )}
        <div
          ref={fieldRef}
          role="textbox"
          tabIndex={0}
          contentEditable="plaintext-only"
          aria-multiline
          aria-label={label}
          aria-placeholder={placeholder}
          aria-autocomplete="list"
          aria-controls={open && showRows ? `${baseId}-list` : undefined}
          aria-activedescendant={open && showRows && !loading ? `${baseId}-${active}` : undefined}
          onInput={onInput}
          onKeyDown={onKeyDown}
          onClick={onFieldClick}
          onBlur={() => change(null)}
          className="max-h-40 min-h-16 overflow-y-auto px-3.5 pt-3 pb-1 text-base leading-6 break-words whitespace-pre-wrap outline-none sm:text-sm sm:leading-6"
        />
      </div>

      <div className="flex items-center justify-between p-1.5">
        <button
          type="button"
          aria-label="Add a mention"
          aria-haspopup="listbox"
          aria-expanded={open}
          onMouseDown={keepFocus}
          onClick={startMention}
          className={cn("grid size-10 place-items-center rounded-lg text-base text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:size-8", open && "bg-accent text-foreground")}
        >
          @
        </button>
        {onSubmit && (
          <button
            type="button"
            aria-label="Send"
            disabled={empty}
            onClick={send}
            className="grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground transition-[opacity,background-color,color] enabled:hover:opacity-90 disabled:bg-muted disabled:text-muted-foreground sm:size-8"
          >
            <ArrowUpIcon aria-hidden weight="bold" className="size-4" />
          </button>
        )}
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div ref={panelRef} popover="manual" onMouseDown={keepFocus} className={popoverClass}>
        {showRows && (
          <div id={`${baseId}-list`} role="listbox" aria-label="Mention" aria-busy={loading || undefined}className="max-h-[var(--room)] scroll-py-1 overflow-y-auto overscroll-contain p-1 [scrollbar-width:thin]">
            {rows.map(({ item, alias, from }, index) => (
              <div
                key={`${item.kind}-${item.id}`}
                id={`${baseId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={index === active}
                aria-disabled={loading || undefined}
                onPointerMove={(event) => onRowMove(event, index)}
                onClick={() => pick(item)}
                className={cn("flex min-h-12 cursor-default items-center gap-2.5 rounded-md px-2 py-1.5 transition-opacity select-none", index === active && !loading && "bg-accent", loading && "opacity-60")}
              >
                <Face item={item} />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    <span title={item.name} className="min-w-0 truncate font-medium">
                      <Marked text={item.name} from={alias ? -1 : from} length={marked} />
                    </span>
                    {alias && (
                      <span className="max-w-28 shrink-0 truncate text-muted-foreground">
                        <Marked text={alias} from={from} length={marked} />
                      </span>
                    )}
                    <span className="ml-auto max-w-[50%] shrink-0 pl-1 text-right text-xs text-muted-foreground tabular-nums">{item.detail}</span>
                  </span>
                  <span className={cn("flex items-start gap-1 text-xs tabular-nums", item.reach === "blocked" ? "text-foreground" : "text-muted-foreground")}>
                    {item.reach === "blocked" && <WarningCircleIcon aria-hidden weight="fill" className="mt-px size-3.5 shrink-0 text-warning" />}
                    {item.reach === "alerts" && <BellIcon aria-hidden className="mt-px size-3.5 shrink-0" />}
                    <span className="min-w-0">{item.effect}</span>
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}
        {error ? (
          <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
            <WarningCircleIcon aria-hidden weight="fill" className="size-4 shrink-0 text-destructive" />
            <p className="min-w-0 flex-1">{error}</p>
            {onRetry && (
              <button type="button" onClick={onRetry} className="h-10 shrink-0 rounded-lg px-2.5 font-medium transition-colors hover:bg-accent sm:h-8">
                Try again
              </button>
            )}
          </div>
        ) : loading && (slow || rows.length === 0) ? (
          <p className={cn("flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground", rows.length > 0 && "border-t border-border")}>
            <CircleNotchIcon aria-hidden className="size-3.5 animate-spin" /> Searching
          </p>
        ) : (
          rows.length === 0 && (
            <div className="px-3 py-2.5">
              <p className="font-medium break-words">Nothing matches &ldquo;{settled}&rdquo;</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Keep writing. Your text stays as you typed it.</p>
            </div>
          )
        )}
      </div>
    </div>
  );
}
