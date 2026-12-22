"use client";

import { useEffect, useState } from "react";
import { StatusIsland, type IslandActivity } from "@/components/status-island";

type Order = {
  state: IslandActivity["state"];
  progress?: number;
  /** Set once the question about the rye loaf has been answered. */
  answer?: string;
  expiredCard?: boolean;
};

const answers = [
  { id: "seeded", label: "Seeded loaf" },
  { id: "without", label: "Leave it out" },
] as const;

const basket = [
  { name: "Rye loaf", count: 1, price: "£4.20" },
  { name: "Cardamom buns", count: 4, price: "£9.60" },
];

/** After this the bakery has started packing and the answer is final. */
const COMMIT = 84;

function advance(order: Order): Order {
  if (order.progress === undefined) return { ...order, progress: 12 };
  if (order.expiredCard) return { ...order, state: "error" };
  const progress = Math.min(100, order.progress + 8);
  if (!order.answer && progress >= 36) return { ...order, state: "choice", progress: 36 };
  return { ...order, progress, state: progress === 100 ? "success" : "running" };
}

function toActivity(order: Order): IslandActivity {
  const base = { id: "order", label: "Order 214" };
  if (order.state === "choice") return { ...base, state: "choice", question: "The rye is sold out. Swap it?", detail: "A seeded loaf costs the same.", answers };
  if (order.state === "error") return { ...base, state: "error", detail: "The card has expired. No money was taken." };
  if (order.state === "success") return { ...base, state: "success", detail: "Ready to collect on Saturday from 9:40." };
  const committed = (order.progress ?? 0) >= COMMIT;
  return {
    ...base,
    state: "running",
    progress: order.progress,
    detail: order.progress === undefined ? "Sending it to the bakery" : committed ? "Packing your order" : "Checking the shelves",
    chosen: committed ? undefined : answers.find((answer) => answer.id === order.answer)?.label,
  };
}

const secondary = "h-11 rounded-lg border border-input px-3.5 font-medium transition-colors hover:bg-accent";

export default function Example() {
  const [order, setOrder] = useState<Order | null>(null);
  const [sketch, setSketch] = useState<number | null>(64);

  useEffect(() => {
    if (order?.state !== "running") return;
    const wait = order.progress === undefined ? 500 : order.answer ? 500 : 300;
    const timer = setTimeout(() => setOrder(advance(order)), wait);
    return () => clearTimeout(timer);
  }, [order]);

  useEffect(() => {
    if (sketch === null || sketch >= 100) return;
    const timer = setTimeout(() => setSketch(sketch + 1), 1200);
    return () => clearTimeout(timer);
  }, [sketch]);

  const activities: IslandActivity[] = [];
  if (order) activities.push(toActivity(order));
  if (sketch !== null) {
    const base = { id: "sketch", label: "Sketch for the christening cake, second version.jpg" };
    activities.push(sketch >= 100 ? { ...base, state: "success", detail: "The bakery can see it now." } : { ...base, state: "running", progress: sketch, detail: "Uploading to your cake request" });
  }

  const remove = (id: string) => (id === "order" ? setOrder(null) : setSketch(null));

  return (
    <div className="relative w-full max-w-sm rounded-xl border border-border bg-card p-4 pt-18 text-[13px] tabular-nums">
      <StatusIsland
        className="absolute top-3"
        activities={activities}
        onAnswer={(_, answer) => setOrder({ state: "running", progress: 36, answer })}
        onUndo={() => setOrder({ state: "choice", progress: 36 })}
        onRetry={() => setOrder({ state: "running" })}
        onCancel={remove}
        onDone={remove}
      />

      <h3 className="text-sm font-medium">Fennel Row Bakery</h3>
      <p className="mt-0.5 text-muted-foreground">Collect on Saturday</p>
      <ul className="mt-3 border-y border-border py-1.5">
        {basket.map((line) => (
          <li key={line.name} className="flex h-8 items-center gap-2">
            <span className="min-w-0 truncate">{line.name}</span>
            <span className="text-muted-foreground">x {line.count}</span>
            <span className="ml-auto">{line.price}</span>
          </li>
        ))}
        <li className="flex h-8 items-center justify-between font-medium">
          <span>Total</span>
          <span>£13.80</span>
        </li>
      </ul>

      <label className="mt-4 block">
        <span className="font-medium">Note for the baker</span>
        <input type="text" autoComplete="off" className="mt-1.5 h-11 w-full rounded-lg border border-input bg-card px-3 text-base sm:text-[13px]" />
      </label>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => setOrder({ state: "running" })} className="h-11 rounded-lg bg-primary px-3.5 font-medium text-primary-foreground transition-opacity hover:opacity-90">
          Place order
        </button>
        <button type="button" onClick={() => setOrder({ state: "running", expiredCard: true })} className={secondary}>
          Use an expired card
        </button>
        {sketch === null && (
          <button type="button" onClick={() => setSketch(4)} className={secondary}>
            Attach sketch
          </button>
        )}
      </div>
    </div>
  );
}
