"use client";

import { useState } from "react";
import { KpiStrip, type KpiPeriod } from "@/components/kpi-strip";

const usd = { style: "currency", currency: "USD", maximumFractionDigits: 0 } as const;
const percent = { style: "percent", maximumFractionDigits: 1 } as const;

const periods: KpiPeriod[] = [
  {
    id: "7d",
    label: "7D",
    compareTo: "previous 7 days",
    metrics: [
      { id: "mrr", label: "Recurring revenue", value: 84210, previous: 82960, format: usd },
      { id: "trials", label: "New trials", value: 143, previous: 151 },
      { id: "conversion", label: "Trial to paid", value: 0.184, previous: 0.171, format: percent },
      { id: "churn", label: "Churn", value: 0.0062, previous: 0.0071, format: percent, lowerIsBetter: true },
    ],
  },
  {
    id: "30d",
    label: "30D",
    compareTo: "previous 30 days",
    metrics: [
      { id: "mrr", label: "Recurring revenue", value: 84210, previous: 78145, format: usd },
      { id: "trials", label: "New trials", value: 618, previous: 547 },
      { id: "conversion", label: "Trial to paid", value: 0.179, previous: 0.182, format: percent },
      { id: "churn", label: "Churn", value: 0.021, previous: 0.026, format: percent, lowerIsBetter: true },
    ],
  },
  {
    id: "12m",
    label: "12M",
    compareTo: "previous 12 months",
    metrics: [
      { id: "mrr", label: "Recurring revenue", value: 84210, previous: 49870, format: usd },
      { id: "trials", label: "New trials", value: 6904, previous: 4212 },
      { id: "conversion", label: "Trial to paid", value: 0.176, previous: 0.149, format: percent },
      { id: "churn", label: "Churn", value: 0.024, previous: 0.031, format: percent, lowerIsBetter: true },
    ],
  },
];

export default function Example() {
  const [metric, setMetric] = useState("mrr");
  return <KpiStrip title="Growth" periods={periods} defaultPeriod="30d" selected={metric} onSelect={setMetric} />;
}
