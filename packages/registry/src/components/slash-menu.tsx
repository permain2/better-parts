"use client";

import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type ComponentType,
  type KeyboardEvent,
} from "react";
import { ArrowsClockwiseIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type SlashItem = {
  id: string;
  label: string;
  group: string;
  icon?: ComponentType<{ className?: string }>;
  /** Other words people type for this block, for example "todo" on Checklist. The one that matched is shown. */
  aliases?: string[];
  /** Two or three words, only when the label is unclear by itself. */
  hint?: string;
};

export type SlashInsert = {
  /** The line without the slash and the query. */
  text: string;
  /** Where the slash was. */
  caret: number;
  /** The line and caret as they were typed. Keep them, so one undo brings them back. */
  typed: { text: string; caret: number };
};

export type SlashMenuProps = Omit<ComponentProps<"textarea">, "value" | "defaultValue" | "onChange"> & {
  items: SlashItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** Change the block, or add one, and put the caret in it. */
  onInsert: (item: SlashItem, insert: SlashInsert) => void;
  /** Makes the slash a plain character, for example in a code block. */
  menuDisabled?: boolean;
  /** State of the items you load. Pass them in `items` when they arrive. Local items work the whole time. */
  remote?: { label: string; status: "ready" | "loading" | "error"; onRetry: () => void };
  /** The query, 150 ms after the last key. At once when the menu opens, and null when it closes. */
  onQueryChange?: (query: string | null) => void;
};

export type SlashMatch = { item: SlashItem; alias?: string; from: number; length: number };

const GAP = 6;
const EDGE = 8;
const MAX_HEIGHT = 320;
/** Less room than this under the caret, and the menu may open above it. */
const ENOUGH_BELOW = 180;
const RETRY = "retry";

const plain = (text: string) => text.toLowerCase().replace(/[\s-]/g, " ");

/** Name first, then alias. Within a rank the order you passed stays. */
export function filterSlashItems(items: SlashItem[], query: string): SlashMatch[] {
  const needle = plain(query).trimEnd();
  if (!needle) return items.map((item) => ({ item, from: 0, length: 0 }));
  return items
    .flatMap((item) => {
      const name = plain(item.label);
      const word = ` ${name}`.indexOf(` ${needle}`);
      const from = word === -1 ? name.indexOf(needle) : word;
      if (from !== -1) return [{ rank: from === 0 ? 0 : word !== -1 ? 1 : 2, match: { item, from, length: needle.length } as SlashMatch }];
      const alias = item.aliases?.find((entry) => plain(entry).startsWith(needle));
      return alias ? [{ rank: 3, match: { item, alias, from: 0, length: needle.length } as SlashMatch }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ match }) => match);
}

const copied = ["font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "word-spacing", "text-indent", "text-transform", "tab-size", "direction", "padding-top", "padding-right", "padding-bottom", "padding-left", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width"];

/** A textarea does not say where a character is, so an invisible copy of it is measured instead. */
function characterRect(field: HTMLTextAreaElement, index: number) {
  const style = getComputedStyle(field);
  const box = field.getBoundingClientRect();
  const mirror = document.createElement("div");
  for (const name of copied) mirror.style.setProperty(name, style.getPropertyValue(name));
  Object.assign(mirror.style, { position: "fixed", top: "0", left: "0", width: `${box.width}px`, boxSizing: "border-box", borderStyle: "solid", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word" });
  mirror.textContent = field.value.slice(0, index);
  const mark = document.createElement("span");
  mark.textContent = field.value.slice(index) || "/";
  mirror.append(mark);
  document.body.append(mirror);
  const origin = mirror.getBoundingClientRect();
  const at = mark.getClientRects()[0] ?? origin;
  mirror.remove();
  const top = box.top + at.top - origin.top - field.scrollTop;
  return { left: box.left + at.left - origin.left, top, bottom: top + at.height };
}

function Marked({ text, from, length }: { text: string; from: number; length: number }) {
  if (length === 0) return text;
  return (
    <>
      {text.slice(0, from)}
      <mark className="bg-transparent text-inherit underline decoration-brand decoration-2 underline-offset-[3px]">{text.slice(from, from + length)}</mark>
      {text.slice(from + length)}
    </>
  );
}

const rowClass = "flex h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 select-none pointer-coarse:h-11";

/** A text field that opens a menu of blocks at the caret when someone types a slash. */
export function SlashMenu({ items, value, onValueChange, onInsert, menuDisabled = false, remote, onQueryChange, ref, onKeyDown, onSelect, onBlur, className, ...field }: SlashMenuProps) {
  const [menu, setMenu] = useState<{ at: number; query: string } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const side = useRef<"top" | "bottom" | null>(null);
  const baseId = useId();
  useImperativeHandle(ref, () => fieldRef.current!, []);

  // The parent may change the text under an open menu, for example on undo.
  const live = menu && !menuDisabled && value.startsWith(`/${menu.query}`, menu.at) ? menu : null;
  if (menu && !live) setMenu(null);
  const open = live !== null;
  const at = live?.at ?? 0;
  const query = live?.query ?? "";
  const searching = query.trim() !== "";

  const groups = useMemo(() => {
    const map = new Map<string, SlashMatch[]>();
    if (!open) return [];
    for (const match of filterSlashItems(items, query)) {
      // While filtering, the best match leads. Headings return when the query is empty.
      const name = searching ? "Results" : match.item.group;
      map.set(name, [...(map.get(name) ?? []), match]);
    }
    return [...map];
  }, [open, items, query, searching]);

  const matches = groups.flatMap(([, list]) => list);
  const failed = remote?.status === "error";
  const rowIds = [...matches.map((match) => match.item.id), ...(failed ? [RETRY] : [])];
  const chosen = activeId === null ? -1 : rowIds.indexOf(activeId);
  // With no match nothing is active, so Enter still makes a new line.
  const active = chosen !== -1 ? chosen : matches.length > 0 ? 0 : -1;
  const optionId = (id: string) => `${baseId}-${id}`;

  const place = useCallback(() => {
    const target = fieldRef.current;
    const panel = panelRef.current;
    if (!target || !panel) return;
    const slash = characterRect(target, at);
    const view = window.visualViewport;
    const top = (view?.offsetTop ?? 0) + EDGE;
    const bottom = (view ? view.offsetTop + view.height : window.innerHeight) - EDGE;
    const below = bottom - slash.bottom - GAP;
    const above = slash.top - GAP - top;
    if (side.current === null) {
      panel.style.maxHeight = `${MAX_HEIGHT}px`;
      side.current = panel.offsetHeight <= below || below >= ENOUGH_BELOW || below >= above ? "bottom" : "top";
    }
    const down = side.current === "bottom";
    const page = document.documentElement;
    panel.style.maxHeight = `${Math.max(88, Math.min(MAX_HEIGHT, down ? below : above))}px`;
    panel.style.left = `${Math.max(EDGE, Math.min(slash.left, page.clientWidth - panel.offsetWidth - EDGE))}px`;
    // Above the caret it hangs from its lower edge, so a shorter list stays next to the text.
    panel.style.top = down ? `${slash.bottom + GAP}px` : "auto";
    panel.style.bottom = down ? "auto" : `${page.clientHeight - slash.top + GAP}px`;
  }, [at]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) {
      side.current = null;
      return;
    }
    if (!panel.matches(":popover-open")) panel.showPopover();
    panel.scrollTop = 0;
    place();
  }, [open, query, place]);

  useEffect(() => {
    if (!open) return;
    const follow = (event: Event) => {
      if (event.target === panelRef.current) return;
      side.current = null;
      place();
    };
    const view = window.visualViewport;
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    view?.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, { capture: true });
      view?.removeEventListener("resize", follow);
    };
  }, [open, place]);

  const report = useRef(onQueryChange);
  useEffect(() => {
    report.current = onQueryChange;
  });
  useEffect(() => {
    if (!open) return;
    return () => report.current?.(null);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => report.current?.(query), query ? 150 : 0);
    return () => clearTimeout(timer);
  }, [open, query]);

  const count = matches.length;
  useEffect(() => {
    const timer = setTimeout(() => setAnnouncement(!open ? "" : count === 0 ? "No block matches" : `${count} ${count === 1 ? "block" : "blocks"}`), open ? 500 : 0);
    return () => clearTimeout(timer);
  }, [open, query, count]);

  function onChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value;
    const caret = event.target.selectionStart;
    const kind = (event.nativeEvent as InputEvent).inputType ?? "";
    const typed = kind.startsWith("insert") && !/Paste|Drop/.test(kind);
    setActiveId(null);
    if (!menuDisabled && typed && next[caret - 1] === "/" && (caret === 1 || /\s/.test(next[caret - 2]!))) {
      setMenu({ at: caret - 1, query: "" });
    } else if (live) {
      const rest = next.slice(live.at + 1, caret);
      // A space right after the slash means it was only a slash, as in 5 / 6.
      const alive = caret > live.at && next[live.at] === "/" && !/^\s|\n/.test(rest);
      setMenu(alive ? { at: live.at, query: rest } : null);
    }
    onValueChange(next);
  }

  function run(id: string | undefined) {
    if (!live || id === undefined) return;
    if (id === RETRY && failed) {
      setActiveId(null);
      remote?.onRetry();
      return;
    }
    const item = matches.find((match) => match.item.id === id)?.item;
    if (!item) return;
    const caret = live.at + 1 + live.query.length;
    setMenu(null);
    onInsert(item, { text: value.slice(0, live.at) + value.slice(caret), caret: live.at, typed: { text: value, caret } });
  }

  function moveTo(index: number) {
    if (rowIds.length === 0) return;
    const next = (index + rowIds.length) % rowIds.length;
    setActiveId(rowIds[next]!);
    if (next === 0) panelRef.current?.scrollTo({ top: 0 });
    else document.getElementById(optionId(rowIds[next]!))?.scrollIntoView({ block: "nearest" });
  }

  /** True when the menu used the key. Every other key belongs to the text. */
  function menuKey(event: KeyboardEvent): boolean {
    if (!live || event.nativeEvent.isComposing || event.keyCode === 229) return false;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
      if (event.key === "Tab") setMenu(null);
      return false;
    }
    if (event.key === "ArrowDown") moveTo(active + 1);
    else if (event.key === "ArrowUp") moveTo(active === -1 ? rowIds.length - 1 : active - 1);
    else if (event.key === "Enter" && active !== -1) run(rowIds[active]);
    else if (event.key === "Escape") {
      event.stopPropagation();
      setMenu(null);
    } else {
      if (["Enter", "Tab", "ArrowLeft", "ArrowRight"].includes(event.key)) setMenu(null);
      return false;
    }
    event.preventDefault();
    return true;
  }

  const optionProps = (id: string) => ({
    id: optionId(id),
    role: "option" as const,
    "aria-selected": rowIds[active] === id,
    // A list that scrolls under a resting mouse reports no movement.
    onPointerMove: (event: { pointerType: string; movementX: number; movementY: number }) => {
      if (event.pointerType !== "touch" && (event.movementX || event.movementY) && rowIds[active] !== id) setActiveId(id);
    },
    onClick: () => run(id),
  });

  return (
    <>
      <textarea
        rows={1}
        {...field}
        ref={fieldRef}
        value={value}
        aria-autocomplete={menuDisabled ? undefined : "list"}
        aria-controls={open ? `${baseId}-list` : undefined}
        aria-activedescendant={open && active !== -1 ? optionId(rowIds[active]!) : undefined}
        onChange={onChange}
        onKeyDown={(event) => {
          if (!menuKey(event)) onKeyDown?.(event);
        }}
        onSelect={(event) => {
          const { selectionStart, selectionEnd } = event.currentTarget;
          if (live && (selectionStart !== selectionEnd || selectionStart !== live.at + 1 + live.query.length)) setMenu(null);
          onSelect?.(event);
        }}
        onBlur={(event) => {
          // Switching to another window also blurs, but the field keeps its place.
          if (document.activeElement !== event.currentTarget) setMenu(null);
          onBlur?.(event);
        }}
        className={cn("field-sizing-content block w-full min-w-0 resize-none bg-transparent text-base placeholder:text-muted-foreground sm:text-sm", className)}
      />
      <span role="status" className="sr-only">
        {announcement}
      </span>

      {open && (
        <div
          ref={panelRef}
          popover="manual"
          data-slot="slash-menu"
          // Keeps the caret in the text while someone clicks or taps in the menu.
          onMouseDown={(event) => event.preventDefault()}
          className={cn(
            "fixed inset-auto m-0 w-[min(280px,calc(100vw-16px))] overflow-x-hidden overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-0 text-[13px] text-popover-foreground shadow-pop [scrollbar-width:thin]",
            "scroll-py-1.5 opacity-0 transition-opacity duration-100 ease-[var(--ease-out-quint)] open:opacity-100 starting:open:opacity-0",
            remote && remote.status !== "ready" && "scroll-pb-14",
          )}
        >
          {count === 0 && <p className="truncate px-4 py-3 text-muted-foreground">No block matches &ldquo;{query}&rdquo;</p>}

          <div id={`${baseId}-list`} role="listbox" aria-label="Blocks">
            {groups.map(([name, list]) => (
              <div key={name} role="group" aria-label={name} className="px-1.5 first:pt-1.5 last:pb-1.5">
                {!searching && (
                  <p aria-hidden className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">
                    {name}
                  </p>
                )}
                {list.map(({ item, alias, from, length }) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.id} {...optionProps(item.id)} className={cn(rowClass, rowIds[active] === item.id && "bg-accent")}>
                      {Icon && (
                        <span aria-hidden className="shrink-0 text-muted-foreground">
                          <Icon className="size-4" />
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate">{alias ? item.label : <Marked text={item.label} from={from} length={length} />}</span>
                      {alias ? (
                        <span className="max-w-[60%] shrink-0 truncate text-xs text-muted-foreground">
                          also called <Marked text={alias} from={from} length={length} />
                        </span>
                      ) : (
                        item.hint && <span className="max-w-[50%] shrink-0 truncate text-xs text-muted-foreground">{item.hint}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
            {remote && failed && (
              <div role="presentation" className="sticky bottom-0 border-t border-border bg-popover p-1.5">
                <div {...optionProps(RETRY)} className={cn(rowClass, rowIds[active] === RETRY && "bg-accent")}>
                  <ArrowsClockwiseIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{remote.label} did not load</span>
                  <span className="shrink-0 text-xs font-medium">Try again</span>
                </div>
              </div>
            )}
          </div>

          {remote?.status === "loading" && (
            <p className="sticky bottom-0 flex h-10 items-center gap-2.5 border-t border-border bg-popover px-4 text-xs text-muted-foreground">
              <CircleNotchIcon aria-hidden className="size-4 shrink-0 animate-spin" />
              <span className="truncate">Loading {remote.label.toLowerCase()}</span>
            </p>
          )}
        </div>
      )}
    </>
  );
}
