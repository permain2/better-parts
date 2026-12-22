"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { PlusIcon, WarningCircleIcon, type IconProps } from "@phosphor-icons/react";
import { popoverClass, useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { cn } from "@/lib/utils";

export type ReactionOption = {
  id: string;
  /** What the reaction says, in one or two words. */
  label: string;
  icon: ComponentType<IconProps>;
};

export type Reaction = {
  id: string;
  /** Everyone who reacted, you included. */
  count: number;
  mine?: boolean;
  /** Other people, without you. May be shorter than the count. */
  names: string[];
};

export type ReactionBarProps = {
  /** Names the bar for assistive tech, for example "Reactions to Maren Holt, 09:12". */
  label: string;
  /** Every reaction people can use. The picker shows the first 20. */
  options: readonly ReactionOption[];
  /** In the order they were first used. */
  reactions: readonly Reaction[];
  /** Save the change. The chip has already moved; reject and it goes back and offers a retry. */
  onToggle: (id: string, on: boolean) => void | Promise<void>;
  readOnly?: boolean;
  className?: string;
};

const MOST = 20;
const COLUMNS = 3;
const LISTED = 6;
const HOVER_DELAY = 300;
const LONG_PRESS = 500;
const SLOP = 10;
/** Chips share one width, so a new digit never pushes the next chip. In pixels, gap included. */
const SLOT = 68;
const NOTE = { full: 132, compact: 68 };

/** Adds or takes back your reaction. The same rule the bar uses while it waits for you to save. */
export function applyReaction(reactions: readonly Reaction[], id: string, on: boolean): Reaction[] {
  const current = reactions.find((reaction) => reaction.id === id);
  if ((current?.mine ?? false) === on) return [...reactions];
  if (!current) return [...reactions, { id, count: 1, mine: true, names: [] }];
  return reactions.map((reaction) => (reaction.id === id ? { ...reaction, mine: on, count: reaction.count + (on ? 1 : -1) } : reaction)).filter((reaction) => reaction.count > 0);
}

/** Never more than four characters: 999, 1.2k, 86k, 2m. */
function short(count: number) {
  if (count < 1000) return String(count);
  if (count < 10_000) return `${Math.floor(count / 100) / 10}k`;
  return count < 1_000_000 ? `${Math.floor(count / 1000)}k` : `${Math.floor(count / 1_000_000)}m`;
}

/** Arrow keys, Home and End between the buttons of one box. */
function walk(event: KeyboardEvent<HTMLElement>, columns: number) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  const at = stops.indexOf(document.activeElement as HTMLButtonElement);
  const moves: Record<string, number> = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: stops.length - 1 };
  if (columns) Object.assign(moves, { ArrowUp: at - columns, ArrowDown: at + columns });
  const next = moves[event.key];
  if (next === undefined) return;
  event.preventDefault();
  stops[next]?.focus();
}

const target = "h-11 sm:h-8 sm:pointer-coarse:h-11";
const chipClass = "inline-flex w-16 shrink-0 touch-manipulation items-center gap-1 rounded-lg border px-1.5 text-xs transition-colors select-none [-webkit-touch-callout:none]";
const mineClass = "border-brand bg-brand-soft font-semibold text-foreground";
const othersClass = "border-border bg-card text-muted-foreground";

export function ReactionBar({ label, options, reactions, onToggle, readOnly = false, className }: ReactionBarProps) {
  const picker = useAnchoredPopover();
  const all = useAnchoredPopover({ align: "end" });
  const { triggerRef: namesAnchor, panelRef: namesPanel, panelProps: namesProps, open: namesOpen, close: hideNames } = useAnchoredPopover();
  const root = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const press = useRef({ x: 0, y: 0, touch: false, spent: false });
  const turns = useRef<Record<string, number>>({});

  /** What you asked for and the parent has not confirmed yet. */
  const [pending, setPending] = useState<Record<string, boolean | undefined>>({});
  const [failed, setFailed] = useState<{ id: string; on: boolean } | null>(null);
  const [said, setSaid] = useState("");
  const [who, setWho] = useState<{ id: string; element: HTMLButtonElement } | null>(null);
  const [stop, setStop] = useState("add");
  const [pointerIn, setPointerIn] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  /** Width left for chips once the add button has its place. */
  const [room, setRoom] = useState(SLOT * 4);

  const current = Object.entries(pending).reduce<readonly Reaction[]>((list, [id, on]) => (on === undefined ? list : applyReaction(list, id, on)), reactions);
  const optionOf = (id: string) => options.find((option) => option.id === id);
  const reactionOf = (id: string): Reaction => current.find((reaction) => reaction.id === id) ?? { id, count: 0, mine: false, names: [] };

  // A chip that drops to zero keeps its place until pointer and focus have left,
  // so its neighbours stay put and a second click undoes the first.
  const held = pointerIn || focusIn || picker.open || all.open;
  const live = current.filter((reaction) => reaction.count > 0 && optionOf(reaction.id)).map((reaction) => reaction.id);
  const [slots, setSlots] = useState(live);
  const order = [...slots.filter((id) => optionOf(id) && (held || live.includes(id))), ...live.filter((id) => !slots.includes(id))];
  if (order.length !== slots.length || order.some((id, index) => id !== slots[index])) setSlots(order);

  const noteWidth = room < 330 ? NOTE.compact : NOTE.full;
  const fits = Math.max(1, Math.floor((room - (failed ? noteWidth + 4 : 0)) / SLOT));
  const visible = order.length <= fits ? order : order.slice(0, fits - 1);
  const folded = order.slice(visible.length);
  const foldedMine = folded.some((id) => reactionOf(id).mine);

  // The bar is one Tab stop. The arrows move between these.
  const stops = [...(readOnly ? [] : ["add"]), ...visible.map((id) => `chip:${id}`), ...(folded.length ? ["all"] : []), ...(failed ? ["retry"] : [])];
  const tabStop = stops.includes(stop) ? stop : stops[0];
  const stopProps = (name: string) => ({ "data-stop": name, tabIndex: name === tabStop ? 0 : -1 });

  const { triggerRef: addRef, panelRef: pickerPanel, open: pickerOpen } = picker;
  const { panelRef: allPanel, open: allOpen } = all;

  useLayoutEffect(() => {
    const box = row.current;
    if (!box) return;
    const measure = () => setRoom(box.clientWidth - (addRef.current?.offsetWidth ?? 0));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [addRef]);

  useEffect(() => {
    const panel = pickerOpen ? pickerPanel : allOpen ? allPanel : null;
    if (panel) requestAnimationFrame(() => panel.current?.querySelector("button")?.focus());
  }, [pickerOpen, allOpen, pickerPanel, allPanel]);

  useEffect(() => {
    if (!who) return;
    hideNames();
    namesAnchor.current = who.element;
    if (who.element.isConnected) namesPanel.current?.showPopover();
  }, [who, hideNames, namesAnchor, namesPanel]);

  useEffect(() => {
    if (!namesOpen) return;
    const onKey = (event: globalThis.KeyboardEvent) => event.key === "Escape" && hideNames();
    const onDown = (event: globalThis.PointerEvent) => event.pointerType !== "mouse" && hideNames();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [namesOpen, hideNames]);

  // A finger never "leaves" the way a mouse does. The next touch somewhere else counts as leaving.
  useEffect(() => {
    if (!pointerIn) return;
    const onDown = (event: globalThis.PointerEvent) => !root.current?.contains(event.target as Node) && setPointerIn(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [pointerIn]);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function send(id: string, on: boolean) {
    if (readOnly) return;
    const name = optionOf(id)?.label ?? id;
    const turn = (turns.current[id] ?? 0) + 1;
    turns.current[id] = turn;
    setFailed(null);
    setPending((list) => ({ ...list, [id]: on }));
    setSaid(on ? `${name} added` : `${name} taken back`);
    let saved = true;
    try {
      await onToggle(id, on);
    } catch {
      saved = false;
    }
    // A later click on the same chip has taken over.
    if (turns.current[id] !== turn) return;
    setPending((list) => ({ ...list, [id]: undefined }));
    if (saved) return;
    setFailed({ id, on });
    setSaid(`${name} was not saved`);
  }

  const toggle = (id: string) => void send(id, !reactionOf(id).mine);

  function pick(id: string) {
    toggle(id);
    picker.close();
    addRef.current?.focus();
  }

  function retry() {
    if (!failed) return;
    // The note is about to go, so hand the focus on first.
    const chip = row.current?.querySelector<HTMLButtonElement>(`[data-stop="${CSS.escape(`chip:${failed.id}`)}"]`);
    (chip ?? addRef.current)?.focus();
    void send(failed.id, failed.on);
  }

  function showNamesAfter(ms: number, id: string, element: HTMLButtonElement, onShow?: () => void) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      onShow?.();
      setWho({ id, element });
    }, ms);
  }

  const chipHandlers = (id: string) => ({
    onPointerEnter: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse") showNamesAfter(HOVER_DELAY, id, event.currentTarget);
    },
    onPointerLeave: (event: PointerEvent<HTMLButtonElement>) => {
      clearTimeout(timer.current);
      if (event.pointerType === "mouse") hideNames();
    },
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      const touch = event.pointerType !== "mouse";
      press.current = { x: event.clientX, y: event.clientY, touch, spent: false };
      if (touch) showNamesAfter(LONG_PRESS, id, event.currentTarget, () => (press.current.spent = true));
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const { x, y, touch, spent } = press.current;
      if (!event.buttons || spent || Math.hypot(event.clientX - x, event.clientY - y) < SLOP) return;
      press.current.spent = true;
      if (touch) clearTimeout(timer.current);
    },
    onPointerUp: () => press.current.touch && clearTimeout(timer.current),
    onPointerCancel: () => clearTimeout(timer.current),
    onContextMenu: (event: MouseEvent) => press.current.touch && event.preventDefault(),
    onFocus: (event: { currentTarget: HTMLButtonElement }) => {
      if (event.currentTarget.matches(":focus-visible")) setWho({ id, element: event.currentTarget });
    },
    onBlur: () => hideNames(),
    onClick: (event: MouseEvent) => {
      // Zero means the keyboard. A long press or a drag has already had its effect.
      if (event.detail !== 0) {
        if (press.current.spent) return;
        // You acted, so the names get out of the way of what is below.
        clearTimeout(timer.current);
        hideNames();
      }
      toggle(id);
    },
  });

  const shown = who ? reactionOf(who.id) : null;
  const people = shown ? [...(shown.mine ? ["You"] : []), ...shown.names] : [];
  const unlisted = shown ? shown.count - Math.min(people.length, LISTED) : 0;

  return (
    <div
      ref={root}
      data-slot="reaction-bar"
      onPointerEnter={() => setPointerIn(true)}
      onPointerLeave={(event) => event.pointerType === "mouse" && setPointerIn(false)}
      onFocus={() => setFocusIn(true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setFocusIn(false)}
      className={cn("w-full min-w-0 text-[13px]", className)}
    >
      <div
        ref={row}
        role="toolbar"
        aria-label={label}
        onKeyDown={(event) => walk(event, 0)}
        onFocus={(event) => setStop(event.target.dataset.stop ?? "add")}
        className={cn("flex items-stretch gap-1", target)}
      >
        {/* First in the row, so it stays where it is however many chips follow. */}
        <button
          {...picker.triggerProps}
          {...stopProps("add")}
          disabled={readOnly}
          aria-haspopup="dialog"
          aria-label="Add reaction"
          className="grid aspect-square h-full shrink-0 touch-manipulation place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors enabled:hover:bg-accent enabled:hover:text-foreground disabled:opacity-40 aria-expanded:bg-accent aria-expanded:text-foreground"
        >
          <PlusIcon aria-hidden weight="bold" className="size-3.5" />
        </button>

        {visible.map((id) => {
          const { count, mine = false } = reactionOf(id);
          const { icon: Icon, label: name } = optionOf(id)!;
          return (
            <button
              key={id}
              type="button"
              {...stopProps(`chip:${id}`)}
              {...chipHandlers(id)}
              aria-pressed={mine}
              aria-disabled={readOnly || undefined}
              aria-label={`${name}, ${count}`}
              aria-describedby={namesOpen && who?.id === id ? namesProps.id : undefined}
              className={cn(chipClass, mine ? mineClass : othersClass, count === 0 && "border-dashed border-muted-foreground opacity-60", readOnly ? cn("cursor-default", !mine && "border-transparent bg-muted") : !mine && "hover:bg-accent hover:text-foreground")}
            >
              <Icon aria-hidden weight={mine ? "fill" : "regular"} className={cn("size-4 shrink-0", mine && "text-brand")} />
              <span key={count} className="flex-1 text-center tabular-nums transition-[opacity,translate] duration-[120ms] ease-[var(--ease-out-quint)] starting:translate-y-1 starting:opacity-0">
                {short(count)}
              </span>
            </button>
          );
        })}

        {folded.length > 0 && (
          <button
            {...all.triggerProps}
            {...stopProps("all")}
            aria-haspopup="dialog"
            aria-label={`+${folded.length} more reactions${foldedMine ? ", yours among them" : ""}`}
            className={cn(chipClass, "justify-center tabular-nums", foldedMine ? mineClass : cn(othersClass, "hover:bg-accent hover:text-foreground"))}
          >
            +{folded.length}
          </button>
        )}

        {failed && (
          <button
            type="button"
            {...stopProps("retry")}
            aria-label={`Not saved. Retry ${optionOf(failed.id)?.label ?? ""}`}
            onClick={retry}
            style={{ width: noteWidth }}
            className="inline-flex shrink-0 touch-manipulation items-center justify-center gap-1 rounded-lg text-xs font-medium whitespace-nowrap text-destructive transition-colors hover:bg-destructive-soft"
          >
            <WarningCircleIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
            {noteWidth === NOTE.full ? "Not saved. Retry" : "Retry"}
          </button>
        )}
      </div>

      <div {...picker.panelProps} role="dialog" aria-label="Add reaction" onKeyDown={(event) => walk(event, COLUMNS)} className={cn(popoverClass, "w-64")}>
        <div className="grid max-h-[min(18rem,60dvh)] grid-cols-3 gap-1 overflow-y-auto overscroll-contain p-1">
          {options.slice(0, MOST).map(({ id, label: name, icon: Icon }) => {
            const mine = reactionOf(id).mine ?? false;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={mine}
                onClick={() => pick(id)}
                className={cn("grid h-14 min-w-0 content-center justify-items-center gap-1 rounded-md px-1 text-xs transition-colors hover:bg-accent focus-visible:-outline-offset-2", mine && "bg-brand-soft font-semibold")}
              >
                <Icon aria-hidden weight={mine ? "fill" : "regular"} className={cn("size-5", mine && "text-brand")} />
                <span className="max-w-full truncate">{name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div {...all.panelProps} role="dialog" aria-label="All reactions" onKeyDown={(event) => walk(event, 1)} className={cn(popoverClass, "w-[min(20rem,calc(100vw-1rem))]")}>
        <div className="max-h-[min(20rem,60dvh)] overflow-y-auto overscroll-contain p-1">
          {order.map((id) => {
            const { count, mine = false, names } = reactionOf(id);
            const { icon: Icon, label: name } = optionOf(id)!;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={mine}
                aria-disabled={readOnly || undefined}
                aria-label={`${name}, ${count}`}
                onClick={() => toggle(id)}
                className={cn("flex w-full items-center gap-2 rounded-md px-2 text-left transition-colors focus-visible:-outline-offset-2", target, readOnly ? "cursor-default" : "hover:bg-accent", count === 0 && "opacity-60")}
              >
                <Icon aria-hidden weight={mine ? "fill" : "regular"} className={cn("size-4 shrink-0", mine && "text-brand")} />
                <span className={cn("max-w-28 shrink-0 truncate", mine && "font-semibold")}>{name}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{[...(mine ? ["You"] : []), ...names].join(", ")}</span>
                <span className={cn("shrink-0 text-xs tabular-nums", mine && "font-semibold")}>{short(count)}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div {...namesProps} popover="manual" role="tooltip" className={cn(popoverClass, "pointer-events-none w-56 px-3 py-2 text-xs")}>
        {shown && (
          <>
            <p className="truncate font-medium">{optionOf(shown.id)?.label}</p>
            {shown.count === 0 && <p className="mt-0.5 text-muted-foreground">Taken back. Press again to undo.</p>}
            {people.slice(0, LISTED).map((name, index) => (
              <p key={`${name}-${index}`} className="mt-0.5 truncate text-muted-foreground">
                {name}
              </p>
            ))}
            {unlisted > 0 && (
              <p className="mt-0.5 text-muted-foreground tabular-nums">
                {people.length ? "and " : ""}
                {unlisted.toLocaleString("en-GB")} {people.length ? "more" : unlisted === 1 ? "person" : "people"}
              </p>
            )}
          </>
        )}
      </div>

      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
