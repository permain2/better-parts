"use client";

import { useEffect, useState } from "react";
import { anyPrice, isInPriceRange, PriceHistogram } from "@/components/price-histogram";

/** What Skarvik Cabins charges for a night: clusters, gaps and three lodges far above the rest. */
const cabins = [
  58, 62, 64, 64, 65, 68, 68, 69, 72, 72, 75, 75, 75, 78, 79,
  84, 85, 85, 88, 89, 89, 92, 95, 95, 95, 95, 98, 99, 99, 99,
  110, 115, 118, 119, 120, 120, 120, 124, 125, 125, 125, 128, 129, 129, 129, 132, 135, 135, 138, 139,
  145, 145, 148, 149, 149, 149, 150, 155, 159, 159,
  185, 189, 189, 195, 195, 195, 198, 199, 199, 199, 205, 210, 215, 219,
  240, 245, 249, 249, 255, 265, 275, 289, 295, 299,
  330, 345, 349, 360, 620, 780, 1450,
];
const inRupiah = cabins.map((price) => price * 20_000);
const samePrice = [140, 140, 140];
const nothing: number[] = [];

const scenes = {
  all: { label: "All cabins", prices: cabins },
  updating: { label: "Updating", prices: cabins },
  error: { label: "Failed to load", prices: cabins },
  loading: { label: "First load", prices: nothing },
  same: { label: "One price", prices: samePrice },
  empty: { label: "No cabins", prices: nothing },
  long: { label: "Long prices", prices: inRupiah },
};
type Scene = keyof typeof scenes;

export default function Example() {
  const [scene, setScene] = useState<Scene>("all");
  const [range, setRange] = useState(anyPrice);
  const [retrying, setRetrying] = useState(false);
  const { prices } = scenes[scene];
  const long = scene === "long";

  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => {
      setRetrying(false);
      setScene("all");
    }, 900);
    return () => clearTimeout(timer);
  }, [retrying]);

  return (
    <div className="grid w-full max-w-md gap-3 text-[13px] tabular-nums">
      <PriceHistogram
        key={long ? "rupiah" : "pounds"}
        title="Price per night"
        noun={{ one: "cabin", many: "cabins" }}
        prices={prices}
        value={range}
        onApply={setRange}
        status={retrying || scene === "updating" || scene === "loading" ? "loading" : scene === "error" ? "error" : "ready"}
        onRetry={() => setRetrying(true)}
        currency={long ? "IDR" : "GBP"}
        locale="en-GB"
        step={long ? 100_000 : 5}
      />
      <div className="flex items-center justify-between gap-3 text-muted-foreground">
        <p className="min-w-0 text-pretty">
          Skarvik Cabins lists {prices.filter((price) => isInPriceRange(price, range)).length} of {prices.length}
        </p>
        <label className="flex shrink-0 items-center gap-2">
          State
          <select
            value={scene}
            onChange={(event) => {
              const next = event.target.value as Scene;
              if ((next === "long") !== long) setRange(anyPrice);
              setRetrying(false);
              setScene(next);
            }}
            className="h-10 rounded-lg border border-input bg-card px-2 text-base text-foreground sm:text-[13px]"
          >
            {Object.entries(scenes).map(([id, item]) => (
              <option key={id} value={id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
