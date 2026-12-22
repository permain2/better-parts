"use client";

import { useState } from "react";
import { SourceFreshness, type DataSource } from "@/components/source-freshness";

const minutes = (count: number) => count * 60_000;

function sampleSources(): DataSource[] {
  const now = Date.now();
  return [
    { id: "bank", name: "Operating account", syncedAt: now - 42_000, everySeconds: 300 },
    { id: "cards", name: "Card processor", syncedAt: now - minutes(3), everySeconds: 300 },
    { id: "store", name: "Online store", syncedAt: now - minutes(31), everySeconds: 900 },
    { id: "books", name: "Accounting", syncedAt: now - minutes(48), everySeconds: 3600 },
    { id: "ads", name: "Ad platforms", syncedAt: now - minutes(410), everySeconds: 3600 },
  ];
}

export default function Example() {
  const [sources] = useState(sampleSources);
  return (
    <SourceFreshness
      sources={sources}
      defaultOpen
      onRefresh={async () => {
        await new Promise((resolve) => setTimeout(resolve, 900 + Math.random() * 900));
        return Date.now();
      }}
    />
  );
}
