"use client";

import { useCallback, useEffect, useState } from "react";
import { PresenceCursors, type CursorPoint, type PresencePeer } from "@/components/presence-cursors";

const bakes = [
  { id: "rye", name: "Seeded rye", count: "48", note: "Bake at 04:30" },
  { id: "buns", name: "Cardamom buns", count: "120", note: "Two trays for school" },
  { id: "focaccia", name: "Olive focaccia", count: "24", note: "Cut into eighths" },
  { id: "croissants", name: "Almond croissants", count: "60", note: "Order more almonds" },
];

/** Where a simulated hand goes: x across the row, y in rows from the top. Null lifts it off the page. */
type Stop = { at: number; to: { x: number; y: number } | null };
type Actor = { id: string; name: string; doing?: string; touch?: boolean; stops: Stop[] };

const LOOP = 18_000;
const DART = 420;
const stop = (at: number, x: number, y: number): Stop => ({ at, to: { x, y } });

// Hands dart, stop and rest. Every pause longer than three seconds puts the name away.
const actors: Actor[] = [
  { id: "mirela", name: "Mirela Costin", doing: "Checking the notes", stops: [stop(0, 0.6, 1.5), stop(1600, 0.68, 1.4), stop(3200, 0.58, 1.6), stop(5200, 0.66, 1.4), stop(6800, 0.62, 1.5), stop(9000, 0.58, 1.6), stop(13_500, 0.58, 3.4), stop(15_800, 0.62, 1.6)] },
  { id: "bart", name: "Bartholomew Achterberg", doing: "Ordering for Friday", stops: [stop(0, 0.88, 3.4), stop(2400, 0.8, 3.3), stop(4600, 0.86, 3.5), stop(9400, 0.8, 2.4), stop(14_000, 0.86, 2.5)] },
  { id: "priya", name: "Priya Nair", doing: "Counting trays", stops: [stop(0, 0.54, 0.5), stop(2100, 0.6, 0.4), stop(4300, 0.52, 2.5), stop(6100, 0.56, 2.4), stop(8200, 0.56, 0.5), stop(13_000, 0.6, 0.4), stop(15_000, 0.56, 0.5)] },
  { id: "sol", name: "Sol Whitcombe", stops: [] },
  { id: "kofi", name: "Kofi Amadi", doing: "On a phone in the shop", touch: true, stops: [stop(0, 0.3, 2.5), { at: 1500, to: null }, stop(6500, 0.5, 0.5), { at: 8000, to: null }, stop(12_000, 0.7, 2.5), { at: 13_500, to: null }] },
  { id: "hanne", name: "Hanne Lind", doing: "Reading along", stops: [stop(0, 0.14, 0.6), stop(7000, 0.18, 1.5), stop(12_500, 0.12, 0.5)] },
  { id: "ruben", name: "Ruben Faal", doing: "Planning the van", stops: [stop(0, 0.48, 3.6), stop(5600, 0.55, 2.6), stop(11_000, 0.46, 3.5)] },
  { id: "edda", name: "Edda Morrow", stops: [{ at: 0, to: null }] },
];

const scenes = [
  { id: "team", label: "A team of four", people: 4 },
  { id: "one", label: "One other person", people: 1 },
  { id: "crowd", label: "A crowd", people: 8 },
  { id: "alone", label: "Only you", people: 0 },
  { id: "loading", label: "Connecting", people: 0 },
  { id: "lost", label: "Connection lost", people: 4 },
] as const;
type SceneId = (typeof scenes)[number]["id"];

function cursorAt({ stops, touch }: Actor, elapsed: number): CursorPoint | null {
  const time = elapsed % LOOP;
  const index = stops.findLastIndex((item) => item.at <= time);
  const current = stops[index];
  if (!current?.to) return null;
  const from = stops.at(index - 1)?.to ?? current.to;
  const t = Math.min(1, (time - current.at) / DART);
  const eased = t ** 3 * (10 - 15 * t + 6 * t * t);
  const x = from.x + (current.to.x - from.x) * eased;
  const y = from.y + (current.to.y - from.y) * eased;
  const row = Math.min(bakes.length - 1, Math.floor(y));
  return { anchor: bakes[row]!.id, x, y: y - row, touch };
}

/** Stands in for your realtime service: positions arrive every 80 ms, and only when someone moved. */
function useSimulatedPeers(count: number, running: boolean) {
  const [peers, setPeers] = useState<PresencePeer[]>([]);

  useEffect(() => {
    const start = Date.now();
    const cast = actors.slice(0, count);
    const read = (before: PresencePeer[]) => {
      let changed = before.length !== cast.length;
      const next = cast.map((actor, index) => {
        const old = before[index];
        const cursor = cursorAt(actor, Date.now() - start);
        const same = old && old.cursor?.anchor === cursor?.anchor && old.cursor?.x === cursor?.x && old.cursor?.y === cursor?.y;
        if (same) return old;
        changed = true;
        const gone = actor.stops.length === 0;
        return { id: actor.id, name: actor.name, doing: actor.doing, cursor, movedAt: gone ? start - 240_000 : Date.now() };
      });
      return changed ? next : before;
    };
    setPeers(read([]));
    if (!running || count === 0) return;
    const timer = setInterval(() => setPeers(read), 80);
    return () => clearInterval(timer);
  }, [count, running]);

  return peers;
}

const field = "h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-base outline-none focus-visible:border-ring focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring sm:text-[13px]";

export default function Example() {
  const [sceneId, setSceneId] = useState<SceneId>("team");
  const [showPointers, setShowPointers] = useState(true);
  const [rows, setRows] = useState(bakes);
  const [mine, setMine] = useState<string | null>(null);
  const scene = scenes.find((item) => item.id === sceneId)!;
  const peers = useSimulatedPeers(scene.people, sceneId !== "lost");

  const share = useCallback((point: CursorPoint | null) => setMine(point ? (point.anchor ?? "sheet") : null), []);
  const edit = (id: string, change: { count?: string; note?: string }) => setRows((list) => list.map((row) => (row.id === id ? { ...row, ...change } : row)));
  const total = rows.reduce((sum, row) => sum + (Number(row.count) || 0), 0);
  const seen = mine === null ? "Your pointer is not shared right now" : `Others see you on ${rows.find((row) => row.id === mine)?.name ?? "the plan"}`;

  return (
    <div className="w-full">
      <PresenceCursors
        peers={peers}
        status={sceneId === "loading" ? "loading" : sceneId === "lost" ? "lost" : "live"}
        showPointers={showPointers}
        onShowPointersChange={setShowPointers}
        onCursorMove={share}
        onRetry={() => setSceneId("team")}
      >
        <div className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2">
          <h2 className="font-medium">Saturday bake plan</h2>
          <p className="text-xs text-muted-foreground tabular-nums">{total} pieces</p>
        </div>
        <ul className="pb-2">
          {rows.map((row) => (
            <li key={row.id} data-cursor-anchor={row.id} className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2 px-4 py-2 sm:grid-cols-[9rem_5rem_minmax(0,1fr)]">
              <span className="truncate">{row.name}</span>
              <input type="number" min={0} aria-label={`Count for ${row.name}`} value={row.count} onChange={(event) => edit(row.id, { count: event.target.value })} className={`${field} text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`} />
              <input aria-label={`Note for ${row.name}`} value={row.note} onChange={(event) => edit(row.id, { note: event.target.value })} className={`${field} col-span-2 sm:col-span-1`} />
            </li>
          ))}
        </ul>
      </PresenceCursors>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <label className="flex items-center gap-2">
          Demo, simulated people
          <select value={sceneId} onChange={(event) => setSceneId(event.target.value as SceneId)} className="h-10 rounded-lg border border-input bg-card px-2 text-base text-foreground sm:text-[13px]">
            {scenes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <p>{seen}</p>
      </div>
    </div>
  );
}
