"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ShortcutProblem = {
  /** "shared": two visible buttons claim it. "reserved": the browser or the system keeps it. */
  reason: "shared" | "reserved";
  /** As a person reads it, for example "Ctrl S". */
  shortcut: string;
  buttons: HTMLElement[];
};

export type ShortcutHintsProps = {
  /** Milliseconds the key is held before badges appear. Shortcuts work from the first one. */
  delay?: number;
  /** Told once per hold about a shortcut that is switched off. Warns in the console when left out. */
  onProblem?: (problem: ShortcutProblem) => void;
};

type Shortcut = { key: string; shift: boolean };
type Entry = Shortcut & { buttons: HTMLElement[]; state: "ready" | "off" | "native" | ShortcutProblem["reason"] };
type Hint = { keys: string[]; shift: boolean; left: number; top: number; right: number; bottom: number };
type Flash = { left: number; top: number; width: number; height: number; borderRadius: string; leaving: boolean };

const TARGETS = ":is(button, a[href], [role=button])[aria-keyshortcuts]";
const DIALOGS = ":is(dialog:modal, [role=dialog][aria-modal=true])";
const NO_HINTS: Hint[] = [];
const BADGE_HEIGHT = 20;
const EDGE = 4;
const GAP = 2;

export function isMac() {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
}

/** The value for `aria-keyshortcuts`: "S" or "Shift+S", held with Command on a Mac and Control elsewhere. */
export function shortcut(keys: string) {
  return `Control+${keys} Meta+${keys}`;
}

/** The first shortcut in an `aria-keyshortcuts` value that this platform can hold. */
function parse(value: string, mac: boolean): Shortcut | null {
  const hold = mac ? "Meta" : "Control";
  for (const option of value.trim().split(/\s+/)) {
    const held = option.split("+");
    const key = held.pop()!.toUpperCase();
    if (/^[A-Z1-9]$/.test(key) && held.includes(hold) && held.every((name) => name === hold || name === "Shift")) return { key, shift: held.includes("Shift") };
  }
  return null;
}

const idOf = ({ key, shift }: Shortcut) => (shift ? `Shift+${key}` : key);

function keysOf({ key, shift }: Shortcut, mac: boolean) {
  if (mac) return shift ? ["⇧", "⌘", key] : ["⌘", key];
  return shift ? ["Ctrl", "Shift", key] : ["Ctrl", key];
}

/** The letter or digit that was pressed, whatever Shift or the keyboard layout made of it. */
function pressedKey(event: KeyboardEvent) {
  if (/^[a-z1-9]$/i.test(event.key)) return event.key.toUpperCase();
  const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
  if (digit) return digit;
  // Cyrillic, Greek and other scripts: fall back to where the key sits.
  return event.key.length === 1 && event.key.charCodeAt(0) > 127 ? (/^Key([A-Z])$/.exec(event.code)?.[1] ?? null) : null;
}

/** New tab, close tab, quit and the like never reach the page, or not in every browser. */
function isReserved({ key, shift }: Shortcut, mac: boolean) {
  if ("NTWQ".includes(key) || (shift && key === "P")) return true;
  return mac && (shift ? "345" : "HM").includes(key);
}

/** Copy, paste, undo and select all belong to the field while someone types in it. */
function isNative(key: string) {
  const active = document.activeElement;
  const rich = active instanceof HTMLElement && active.isContentEditable;
  if (rich || active?.matches("textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit])")) return (rich ? "ACVXYZBIU" : "ACVXYZ").includes(key);
  return "CX".includes(key) && String(window.getSelection()) !== "";
}

function topDialog() {
  return document.activeElement?.closest(DIALOGS) ?? [...document.querySelectorAll(DIALOGS)].at(-1) ?? null;
}

/** Reads the page as it is now. The badges and the key handler both start here, so they cannot disagree. */
function survey(mac: boolean) {
  const entries = new Map<string, Entry>();
  for (const button of (topDialog() ?? document).querySelectorAll<HTMLElement>(TARGETS)) {
    const found = parse(button.getAttribute("aria-keyshortcuts") ?? "", mac);
    if (!found || button.closest("[inert]") || !button.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const entry = entries.get(idOf(found));
    if (entry) entry.buttons.push(button);
    else entries.set(idOf(found), { ...found, buttons: [button], state: "ready" });
  }
  for (const entry of entries.values()) {
    if (isReserved(entry, mac)) entry.state = "reserved";
    else if (entry.buttons.length > 1) entry.state = "shared";
    else if (isNative(entry.key)) entry.state = "native";
    else if (entry.buttons[0]!.matches(":disabled, [aria-disabled=true], [aria-busy=true]")) entry.state = "off";
  }
  return entries;
}

/** Badges for the ready buttons a person can see: not scrolled away and not under something else. */
function hintsFor(entries: Map<string, Entry>, mac: boolean): Hint[] {
  return [...entries.values()].flatMap((entry) => {
    if (entry.state !== "ready") return [];
    const button = entry.buttons[0]!;
    const { left, top, right, bottom } = button.getBoundingClientRect();
    if (!button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))) return [];
    return [{ keys: keysOf(entry, mac), shift: entry.shift, left, top, right, bottom }];
  });
}

type Spot = { x: number; y: number; width: number };

/** Top right corner first, then the other corners, then below. Inside the window and clear of other badges. */
function place(hint: Hint, width: number, taken: Spot[]): Spot {
  const { clientWidth, clientHeight } = document.documentElement;
  // Mostly outside the button, so the badge and its ring stay clear of the label in a 40px control.
  const [left, right, top, bottom] = [hint.left - 6, hint.right - width + 6, hint.top - 12, hint.bottom - 8];
  const corners = [[right, top], [right, bottom], [left, top], [left, bottom]];
  const below = taken.map((_, index) => [right, bottom + (index + 1) * (BADGE_HEIGHT + GAP)]);
  const spots = [...corners, ...below].map(([x, y]) => ({
    x: Math.round(Math.max(EDGE, Math.min(x!, clientWidth - width - EDGE))),
    y: Math.round(Math.max(EDGE, Math.min(y!, clientHeight - BADGE_HEIGHT - EDGE))),
    width,
  }));
  const isFree = (spot: Spot) => taken.every((other) => spot.x >= other.x + other.width + GAP || other.x >= spot.x + width + GAP || Math.abs(spot.y - other.y) >= BADGE_HEIGHT + GAP);
  return spots.find(isFree) ?? spots[0]!;
}

/**
 * Render it once, anywhere. It finds every visible button and link with
 * `aria-keyshortcuts`, runs the shortcut, and shows it while the key is held.
 */
export function ShortcutHints({ delay = 400, onProblem }: ShortcutHintsProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const coveredDialog = useRef<Element | null>(null);
  const report = useRef(onProblem);
  const [hints, setHints] = useState(NO_HINTS);
  const [shift, setShift] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);

  useEffect(() => {
    report.current = onProblem;
  }, [onProblem]);

  useEffect(() => {
    const mac = isMac();
    const holdKey = mac ? "Meta" : "Control";
    const reported = new Set<string>();
    let shown = false;
    let wait: ReturnType<typeof setTimeout> | undefined;
    let watch: ReturnType<typeof setInterval> | undefined;
    let flashTimers: ReturnType<typeof setTimeout>[] = [];

    const hide = () => {
      clearTimeout(wait);
      clearInterval(watch);
      shown = false;
      setHints(NO_HINTS);
    };

    const read = () => {
      const entries = survey(mac);
      for (const [id, entry] of entries) {
        if ((entry.state !== "shared" && entry.state !== "reserved") || reported.has(id)) continue;
        reported.add(id);
        const problem: ShortcutProblem = { reason: entry.state, shortcut: keysOf(entry, mac).join(" "), buttons: entry.buttons };
        if (report.current) report.current(problem);
        else console.warn(`ShortcutHints: ${problem.shortcut} is ${problem.reason === "shared" ? "on more than one visible button" : "kept by the browser or the system"}, so it is switched off.`, problem.buttons);
      }
      return entries;
    };

    const look = () => {
      const next = hintsFor(read(), mac);
      setHints((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };

    const run = (button: HTMLElement) => {
      const { left, top, width, height } = button.getBoundingClientRect();
      const { borderRadius } = getComputedStyle(button);
      flashTimers.forEach(clearTimeout);
      setFlash({ left, top, width, height, borderRadius, leaving: false });
      flashTimers = [setTimeout(() => setFlash((current) => current && { ...current, leaving: true }), 120), setTimeout(() => setFlash(null), 240)];
      button.click();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      setShift(event.shiftKey);
      if (event.key === "Shift") return;
      if (event.key === holdKey) {
        if (event.repeat) return;
        hide();
        reported.clear();
        if (event.altKey) return;
        wait = setTimeout(() => {
          shown = true;
          look();
          // Nothing announces that a button moved, went busy or left, so look again while the key is down.
          watch = setInterval(look, 100);
        }, delay);
        return;
      }
      if (event.key === "Escape" && shown) {
        // The first Escape puts the badges away. A dialog under them stays open.
        event.preventDefault();
        event.stopPropagation();
        return hide();
      }

      const key = pressedKey(event);
      const held = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
      const entry = key && held && !event.altKey ? read().get(idOf({ key, shift: event.shiftKey })) : undefined;
      if (!entry || entry.state === "native") return hide();

      // Also when it is switched off: a disabled Save must not open the browser's own save window.
      event.preventDefault();
      if (!shown) clearTimeout(wait);
      if (entry.state === "ready" && !event.repeat) run(entry.buttons[0]!);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      setShift(event.shiftKey);
      if (event.key === holdKey) hide();
    };

    // On blur the release may never arrive, so the hold ends there too.
    const onBlur = () => {
      setShift(false);
      hide();
    };

    const options = { capture: true, passive: true };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", hide, options);
    window.addEventListener("wheel", hide, options);
    window.addEventListener("scroll", hide, options);
    return () => {
      hide();
      flashTimers.forEach(clearTimeout);
      setFlash(null);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", hide, options);
      window.removeEventListener("wheel", hide, options);
      window.removeEventListener("scroll", hide, options);
    };
  }, [delay]);

  // Before the paint: put the layer on top, measure each badge and give it a free corner.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const isOpen = layer.matches(":popover-open");
    if (hints.length === 0 && !flash) {
      if (isOpen) layer.hidePopover();
      return;
    }
    // A dialog that opened later lies above the layer until the layer joins again.
    const dialog = topDialog();
    if (isOpen && coveredDialog.current !== dialog) layer.hidePopover();
    if (!layer.matches(":popover-open")) layer.showPopover();
    coveredDialog.current = dialog;

    const taken: Spot[] = [];
    layer.querySelectorAll<HTMLElement>("[data-slot=shortcut-hint]").forEach((badge, index) => {
      const hint = hints[index];
      if (!hint) return;
      const spot = place(hint, badge.offsetWidth, taken);
      badge.style.translate = `${spot.x}px ${spot.y}px`;
      taken.push(spot);
    });
  }, [hints, flash]);

  return (
    <div
      ref={layerRef}
      popover="manual"
      aria-hidden
      data-slot="shortcut-hints"
      className="pointer-events-none fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0"
    >
      {flash && (
        <span
          style={{ left: flash.left, top: flash.top, width: flash.width, height: flash.height, borderRadius: flash.borderRadius }}
          className={cn("absolute border-2 border-brand bg-brand/15 transition-opacity duration-[120ms] ease-[var(--ease-out-quint)] motion-reduce:transition-none", flash.leaving && "opacity-0")}
        />
      )}
      {hints.map((hint) => {
        const dimmed = shift && !hint.shift;
        return (
          <span
            key={hint.keys.join("+")}
            data-slot="shortcut-hint"
            data-dimmed={dimmed || undefined}
            className={cn(
              "absolute top-0 left-0 flex h-5 items-center gap-1 rounded-sm px-1.5 text-[11px] leading-none font-medium whitespace-nowrap tabular-nums ring-2 ring-background",
              "transition-[opacity,background-color,color] duration-100 ease-[var(--ease-out-quint)] motion-reduce:transition-none starting:opacity-0",
              dimmed ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground",
            )}
          >
            {hint.keys.map((key) => (
              <kbd key={key} className="font-sans">
                {key}
              </kbd>
            ))}
          </span>
        );
      })}
    </div>
  );
}
