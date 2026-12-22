"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { CaretDownIcon, WarningIcon } from "@phosphor-icons/react";
import { popoverClass, useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { cn } from "@/lib/utils";

export type CursorPoint = {
  /**
   * The `data-cursor-anchor` of the element under the pointer. With one, the
   * pointer lands on the same thing on every screen width. Without one, x and y
   * count from the whole surface.
   */
  anchor?: string;
  /** From 0 at the left edge to 1 at the right. */
  x: number;
  /** From 0 at the top edge to 1 at the bottom. */
  y: number;
  /** A tap, drawn as a contact point instead of an arrow. */
  touch?: boolean;
};

export type PresencePeer = {
  id: string;
  name: string;
  /** Null when their pointer is off the surface. */
  cursor: CursorPoint | null;
  /** When their pointer last moved, as Date.now() on this device. Resting and away follow from it. */
  movedAt: number;
  /** Shown in the people list, for example "Checking the counts". */
  doing?: string;
};

export type PresenceCursorsProps = {
  /** Everyone else on the page. Leave yourself out. */
  peers: PresencePeer[];
  status?: "loading" | "live" | "lost";
  /** Off hides every pointer for this viewer only. The avatars stay. */
  showPointers: boolean;
  onShowPointersChange: (show: boolean) => void;
  /** Your own position, at most every 80 ms. Null when you leave the surface. */
  onCursorMove?: (point: CursorPoint | null) => void;
  /** Adds a button when the connection is lost. */
  onRetry?: () => void;
  /** Avatars before the rest become a count. */
  maxAvatars?: number;
  /** The shared surface. Mark its rows or blocks with data-cursor-anchor. */
  children: ReactNode;
  className?: string;
};

type Mood = "moving" | "resting" | "away" | "off" | "lost";
type Box = { left: number; top: number; right: number; bottom: number };

const REST = 3_000;
const AWAY = 60_000;
const SEND = 80;
const TYPING = 1_200;
const CONTACT = 1_500;
/** Names closer than this to your own pointer step aside. */
const CLEAR = 80;

// The accent means selected, so nobody gets it as their own colour. After four
// people the shape changes too: hollow pointer, dashed avatar.
const tones = ["text-chart-2", "text-chart-3", "text-chart-4", "text-chart-5"];

const moodText: Record<Mood, string> = {
  moving: "Pointing now",
  resting: "Pointer resting",
  away: "Away",
  off: "No pointer on the page",
  lost: "Last known",
};

function moodOf(peer: PresencePeer, now: number, lost: boolean): Mood {
  if (lost) return "lost";
  if (now >= peer.movedAt + AWAY) return "away";
  if (!peer.cursor) return "off";
  return now >= peer.movedAt + REST ? "resting" : "moving";
}

function describe(peer: PresencePeer, mood: Mood) {
  return (mood === "moving" || mood === "resting") && peer.doing ? peer.doing : moodText[mood];
}

const initials = (name: string) => name.split(" ").map((part) => part[0]).slice(0, 2).join("");
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function locate(event: PointerEvent<HTMLElement>): CursorPoint {
  const surface = event.currentTarget;
  const marked = (event.target as Element).closest<HTMLElement>("[data-cursor-anchor]");
  const area = marked && surface.contains(marked) ? marked : surface;
  const rect = area.getBoundingClientRect();
  return {
    anchor: area === surface ? undefined : area.dataset.cursorAnchor,
    x: clamp((event.clientX - rect.left) / (rect.width || 1)),
    y: clamp((event.clientY - rect.top) / (rect.height || 1)),
  };
}

function Avatar({ name, slot, dim, found }: { name: string; slot: number; dim: boolean; found: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full border-2 border-current bg-card",
        tones[slot % tones.length],
        slot % 8 >= tones.length && "border-dashed",
        dim && "bg-muted text-input",
        found && "outline-2 outline-offset-1 outline-brand",
      )}
    >
      <span className={cn("text-[11px] font-medium", dim ? "text-muted-foreground" : "text-foreground")}>{initials(name)}</span>
    </span>
  );
}

export function PresenceCursors({
  peers,
  status = "live",
  showPointers,
  onShowPointersChange,
  onCursorMove,
  onRetry,
  maxAvatars = 5,
  children,
  className,
}: PresenceCursorsProps) {
  const pop = useAnchoredPopover();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<string, HTMLElement>());
  const boxes = useRef(new Map<string, Box>());
  /** Your own pointer, in window pixels. */
  const hand = useRef<{ x: number; y: number } | null>(null);

  const [now, setNow] = useState(0);
  const [foundId, setFoundId] = useState<string | null>(null);
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [dragging, setDragging] = useState(false);

  // First come, first served, and kept: a colour never changes hands when someone leaves.
  const slots = useRef(new Map<string, number>());
  /** The last kind of pointer each person had, so a contact point fades out as one. */
  const touched = useRef(new Map<string, boolean>());
  for (const peer of peers) {
    if (!slots.current.has(peer.id)) slots.current.set(peer.id, slots.current.size);
    if (peer.cursor) touched.current.set(peer.id, Boolean(peer.cursor.touch));
  }

  const live = status === "live";
  const found = peers.find((peer) => peer.id === foundId)?.id ?? null;
  const people = peers.map((peer) => {
    const mood = moodOf(peer, now, status === "lost");
    const visible = live && (mood === "moving" || mood === "resting") && (showPointers || peer.id === found);
    return {
      peer,
      mood,
      slot: slots.current.get(peer.id)!,
      dim: mood === "away" || mood === "lost",
      point: visible ? peer.cursor : null,
      named: peer.id === spotlight || (!typing && !dragging && (mood === "moving" || peer.id === found)),
    };
  });

  // Wake up exactly when the next person starts to rest or goes away.
  useEffect(() => {
    const next = Math.min(...peers.flatMap((peer) => [peer.movedAt + REST, peer.movedAt + AWAY]).filter((time) => time > now));
    if (next === Infinity) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [peers, now]);

  const latest = useRef({ people, onCursorMove, live });
  latest.current = { people, onCursorMove, live };

  /** Marks the names your own pointer is close to. Runs on every move, so it skips React. */
  const stepAside = useCallback(() => {
    const frame = surfaceRef.current?.getBoundingClientRect();
    if (!frame) return;
    for (const [id, box] of boxes.current) {
      const element = pointers.current.get(id);
      if (!element) continue;
      const x = (hand.current?.x ?? Infinity) - frame.left;
      const y = (hand.current?.y ?? Infinity) - frame.top;
      const gap = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
      // A little slack on the way out, so a name on the border does not flicker.
      element.toggleAttribute("data-near", gap < (element.hasAttribute("data-near") ? CLEAR + 16 : CLEAR));
    }
  }, []);

  const place = useCallback(
    (jump = false) => {
      const surface = surfaceRef.current;
      if (!surface) return;
      const frame = surface.getBoundingClientRect();
      for (const { peer, point } of latest.current.people) {
        const element = pointers.current.get(peer.id);
        if (!element) continue;
        const area = point?.anchor ? surface.querySelector(`[data-cursor-anchor="${CSS.escape(point.anchor)}"]`) : surface;
        // No pointer is better than one on the wrong thing.
        if (!point || !area) {
          element.removeAttribute("data-on");
          boxes.current.delete(peer.id);
          continue;
        }
        const rect = area.getBoundingClientRect();
        const x = Math.round(rect.left - frame.left + clamp(point.x) * rect.width);
        const y = Math.round(rect.top - frame.top + clamp(point.y) * rect.height);
        const transform = `translate(${x}px, ${y}px)`;
        if (jump || !element.hasAttribute("data-on")) {
          element.style.transition = "none";
          element.style.transform = transform;
          element.getBoundingClientRect();
          element.style.transition = "";
        } else element.style.transform = transform;
        element.setAttribute("data-on", "");

        const label = element.querySelector<HTMLElement>("[data-slot=presence-name]")!;
        const { offsetWidth: width, offsetHeight: height } = label;
        const left = x + 12 + width > frame.width;
        const up = y + 20 + height > frame.height;
        element.toggleAttribute("data-left", left);
        element.toggleAttribute("data-up", up);
        const from = { x: left ? x - 4 - width : x + 12, y: up ? y - 8 - height : y + 20 };
        boxes.current.set(peer.id, { left: from.x, top: from.y, right: from.x + width, bottom: from.y + height });
      }
      for (const id of boxes.current.keys()) if (!pointers.current.has(id)) boxes.current.delete(id);
      stepAside();
    },
    [stepAside],
  );

  // Every render, because the content under the pointers may have moved too.
  useLayoutEffect(() => place());

  useEffect(() => {
    const observer = new ResizeObserver(() => place(true));
    observer.observe(surfaceRef.current!);
    return () => observer.disconnect();
  }, [place]);

  // Your own position: the newest one, at a steady pace.
  const sending = useRef<{ timer?: ReturnType<typeof setTimeout>; lift?: ReturnType<typeof setTimeout>; point: CursorPoint | null; at: number }>({ point: null, at: 0 });
  const typingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function flush() {
    const queue = sending.current;
    clearTimeout(queue.timer);
    queue.timer = undefined;
    queue.at = Date.now();
    if (latest.current.live) latest.current.onCursorMove?.(queue.point);
  }

  function send(point: CursorPoint) {
    const queue = sending.current;
    queue.point = point;
    queue.timer ??= setTimeout(flush, Math.max(0, SEND - (Date.now() - queue.at)));
  }

  function leave() {
    sending.current.point = null;
    flush();
  }

  useEffect(
    () => () => {
      clearTimeout(sending.current.timer);
      clearTimeout(sending.current.lift);
      clearTimeout(typingTimer.current);
      // Strict mode runs this once and carries on, so leave nothing half queued.
      sending.current = { point: null, at: 0 };
    },
    [],
  );

  const press = useRef({ x: 0, y: 0 });
  const nativeDrag = useRef(false);

  useEffect(() => {
    if (!dragging) return;
    const stop = (event: Event) => {
      // The browser cancels the pointer when a native drag begins. That is not the end of it.
      if (event.type === "pointercancel" && nativeDrag.current) return;
      nativeDrag.current = false;
      setDragging(false);
    };
    const ends = ["pointerup", "pointercancel", "dragend"];
    for (const name of ends) window.addEventListener(name, stop);
    return () => {
      for (const name of ends) window.removeEventListener(name, stop);
    };
  }, [dragging]);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.buttons && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 4) setDragging(true);
    // A moving finger scrolls. Only a tap points at something.
    if (event.pointerType === "touch") return;
    hand.current = { x: event.clientX, y: event.clientY };
    stepAside();
    send(locate(event));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch") return;
    // Names step aside for a tap too, for as long as the contact shows.
    hand.current = { x: event.clientX, y: event.clientY };
    stepAside();
    send({ ...locate(event), touch: true });
    clearTimeout(sending.current.lift);
    sending.current.lift = setTimeout(() => {
      hand.current = null;
      stepAside();
      leave();
    }, CONTACT);
  }

  function onPointerLeave(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch") return;
    hand.current = null;
    stepAside();
    leave();
  }

  function onInput() {
    setTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), TYPING);
  }

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // By code, because Option turns the backslash into another character.
      if (event.code === "Backslash" && event.altKey && (event.ctrlKey || event.metaKey) && !event.repeat) {
        event.preventDefault();
        onShowPointersChange(!showPointers);
      } else if (event.key === "Escape" && !event.defaultPrevented && !pop.open) setFoundId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPointers, onShowPointersChange, pop.open]);

  function find(id: string) {
    if (id === found) return setFoundId(null);
    setFoundId(id);
    const person = people.find(({ peer }) => peer.id === id);
    const point = live && person && !person.dim ? person.peer.cursor : null;
    if (!point) return;
    const area = point.anchor ? surfaceRef.current?.querySelector(`[data-cursor-anchor="${CSS.escape(point.anchor)}"]`) : pointers.current.get(id);
    area?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  const subject = people.find(({ peer }) => peer.id === (spotlight ?? found));
  const message =
    status === "loading"
      ? "Connecting to the page"
      : status === "lost"
        ? "Connection lost. Pointers are off."
        : subject
          ? `${subject.peer.name}: ${describe(subject.peer, subject.mood)}`
          : peers.length === 0
            ? "Only you are here"
            : !showPointers
              ? "Pointers hidden, for you only"
              : peers.length === 1
                ? `${peers[0]!.name} is here`
                : `${peers.length} others are here`;

  const extra = peers.length - maxAvatars;

  return (
    <div data-slot="presence-cursors" className={cn("@container min-w-0 rounded-xl border border-border bg-card text-[13px]", className)}>
      <div className="flex flex-col border-b border-border py-1.5 pr-2 pl-3 @xl:flex-row @xl:items-center @xl:gap-2">
        {status === "loading" ? (
          <div aria-hidden className="flex">
            {[0, 1, 2].map((item) => (
              <span key={item} className="grid size-11 place-items-center">
                <span className="size-9 animate-pulse rounded-full bg-muted motion-reduce:animate-none" />
              </span>
            ))}
          </div>
        ) : (
          peers.length > 0 && (
            <div className="flex flex-wrap">
              {people.slice(0, maxAvatars).map(({ peer, slot, dim, mood }) => (
                <button
                  key={peer.id}
                  type="button"
                  aria-label={`Find ${peer.name}${dim ? `, ${moodText[mood].toLowerCase()}` : ""}`}
                  aria-pressed={peer.id === found}
                  onClick={() => find(peer.id)}
                  onFocus={(event: FocusEvent<HTMLButtonElement>) => event.currentTarget.matches(":focus-visible") && setSpotlight(peer.id)}
                  onBlur={() => setSpotlight(null)}
                  onPointerEnter={(event) => event.pointerType === "mouse" && setSpotlight(peer.id)}
                  onPointerLeave={() => setSpotlight(null)}
                  className="grid size-11 place-items-center rounded-lg transition-colors hover:bg-accent focus-visible:-outline-offset-2 aria-pressed:bg-brand-soft"
                >
                  <Avatar name={peer.name} slot={slot} dim={dim} found={peer.id === found} />
                </button>
              ))}
              <button
                {...pop.triggerProps}
                aria-label={extra > 0 ? `${extra} more, show everyone` : "Show everyone here"}
                className={cn("grid size-11 place-items-center rounded-lg text-xs font-medium text-muted-foreground tabular-nums transition-colors hover:bg-accent hover:text-foreground focus-visible:-outline-offset-2", pop.open && "bg-accent")}
              >
                {extra > 0 ? `+${extra}` : <CaretDownIcon aria-hidden className="size-4" />}
              </button>
            </div>
          )
        )}

        <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2 pl-1">
          {status === "lost" && <WarningIcon aria-hidden weight="fill" className="size-4 shrink-0 text-warning" />}
          <p aria-live={spotlight ? "off" : "polite"} className={cn("line-clamp-2 min-w-0 flex-1 text-xs text-muted-foreground tabular-nums", status === "lost" && "text-foreground")}>
            {message}
          </p>
          {status === "lost" && onRetry ? (
            <button type="button" onClick={onRetry} className="h-10 shrink-0 rounded-lg border border-input px-3 font-medium transition-colors hover:bg-accent">
              Try again
            </button>
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={showPointers}
              aria-keyshortcuts={"Control+Alt+\\ Meta+Alt+\\"}
              title={"Ctrl+Alt+\\ or Option+Command+\\"}
              onClick={() => onShowPointersChange(!showPointers)}
              className="flex h-11 shrink-0 items-center gap-2 rounded-lg px-2 font-medium whitespace-nowrap transition-colors hover:bg-accent focus-visible:-outline-offset-2"
            >
              Show pointers
              <span aria-hidden className={cn("flex h-5 w-8 items-center rounded-full p-0.5 transition-colors", showPointers ? "bg-primary" : "bg-muted-foreground")}>
                <span className={cn("size-4 rounded-full bg-card transition-transform duration-150 ease-[var(--ease-out-quint)]", showPointers && "translate-x-3")} />
              </span>
            </button>
          )}
        </div>
      </div>

      <div {...pop.panelProps} role="group" aria-label="People on this page" className={cn(popoverClass, "w-72 max-w-[calc(100vw-1rem)]")}>
        <ul className="max-h-[min(22rem,60dvh)] overflow-y-auto p-1">
          {people.map(({ peer, mood, slot, dim }) => (
            <li key={peer.id}>
              <button
                type="button"
                aria-pressed={peer.id === found}
                onClick={() => {
                  find(peer.id);
                  pop.close();
                  pop.triggerRef.current?.focus();
                }}
                className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-accent focus-visible:-outline-offset-2 aria-pressed:bg-brand-soft"
              >
                <Avatar name={peer.name} slot={slot} dim={dim} found={peer.id === found} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium wrap-break-word">{peer.name}</span>
                  <span className="block text-xs wrap-break-word text-muted-foreground">{describe(peer, mood)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div
        ref={surfaceRef}
        data-slot="presence-surface"
        className="relative"
        onPointerDown={(event) => {
          press.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDragStart={() => {
          nativeDrag.current = true;
          setDragging(true);
        }}
        onInput={onInput}
        onScrollCapture={() => place(true)}
      >
        {children}

        {/* Never catches a click and never takes focus. The people list says the same in words. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-clip rounded-b-xl select-none">
          {people.map(({ peer, slot, named }) => {
            const hollow = slot % 8 >= tones.length;
            return (
              <div
                key={peer.id}
                ref={(node) => {
                  if (node) pointers.current.set(peer.id, node);
                  else pointers.current.delete(peer.id);
                }}
                data-slot="presence-pointer"
                data-peer={peer.id}
                className={cn(
                  "group/pointer absolute top-0 left-0 size-0 opacity-0 transition-[transform,opacity] duration-150 ease-[var(--ease-out-quint)] data-on:opacity-100 motion-reduce:transition-none",
                  tones[slot % tones.length],
                )}
              >
                {peer.id === found && <span className="absolute -top-4 -left-4 size-8 rounded-full border-2 border-brand" />}
                {touched.current.get(peer.id) ? (
                  <span className={cn("absolute -top-3 -left-3 size-6 rounded-full border-2 border-current", hollow ? "border-dashed" : "bg-current/25")} />
                ) : (
                  <svg viewBox="-1 -1 16 20" className="absolute -top-px -left-px h-5 w-4 overflow-visible">
                    <path d="M0 0v14.5l3.9-3.4 2.6 5.9 2.9-1.3-2.6-5.7h5.4z" strokeWidth="1.5" strokeLinejoin="round" className={hollow ? "fill-card stroke-current" : "fill-current stroke-card"} />
                  </svg>
                )}
                <span
                  data-slot="presence-name"
                  className={cn(
                    "absolute top-5 left-3 w-max max-w-30 truncate rounded-md border border-input bg-popover px-1.5 py-0.5 text-xs font-medium text-popover-foreground transition-opacity duration-150 ease-[var(--ease-out-quint)]",
                    "group-data-left/pointer:right-1 group-data-left/pointer:left-auto group-data-up/pointer:top-auto group-data-up/pointer:bottom-2",
                    !named && "opacity-0",
                    // Asking for someone by keyboard or hover beats the clear zone.
                    peer.id !== spotlight && "group-data-near/pointer:opacity-0",
                  )}
                >
                  {peer.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
