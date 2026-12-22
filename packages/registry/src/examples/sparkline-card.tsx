"use client";

import { SparklineCard, type SparkPoint } from "@/components/sparkline-card";

const series = (values: number[]): SparkPoint[] => values.map((value, index) => ({ date: `2026-12-${String(index + 1).padStart(2, "0")}`, value }));

const volume = series([18.2, 19.1, 17.8, 20.4, 22.6, 21.9, 19.7, 23.1, 24.8, 24.1, 26.3, 25.2, 27.9, 29.4, 28.6, 27.1, 30.2, 31.8, 31.1, 33.4]);
const latency = series([412, 405, 418, 396, 388, 391, 372, 380, 366, 351, 358, 344, 339, 342, 331, 326, 334, 318, 312, 305]);

export default function Example() {
  return (
    <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
      <SparklineCard label="Payment volume" points={volume.map((point) => ({ ...point, value: point.value * 1000 }))} format={{ style: "currency", currency: "USD", maximumFractionDigits: 0 }} />
      <SparklineCard label="Checkout latency" points={latency} format={{ style: "unit", unit: "millisecond" }} lowerIsBetter />
    </div>
  );
}
