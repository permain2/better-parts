"use client";

import { useState } from "react";
import { BentoCell, BentoGrid } from "@/components/bento-grid";
import { CodeTabs, packageTabs } from "@/components/code-tabs";
import { SparklineCard } from "@/components/sparkline-card";
import { StatusPicker, statusOptions, type StatusValue } from "@/components/status-picker";

const points = [31, 34, 33, 38, 41, 39, 44, 47, 45, 52, 56, 54, 61, 66].map((value, index) => ({
  date: `2026-12-${String(index + 8).padStart(2, "0")}`,
  value,
}));

export default function Example() {
  const [status, setStatus] = useState<StatusValue>("doing");
  return (
    <BentoGrid>
      <BentoCell
        span={4}
        title="Bookings follow the tide table"
        description="Drag across the line to read any day. The number, the change and the date move together."
        visual={<SparklineCard label="Bookings per hour" points={points} className="border-0 p-0" />}
      />
      <BentoCell
        span={2}
        surface="sunken"
        title="States you can set from the keyboard"
        description="Open it and press a number."
        visual={
          <div className="grid h-full min-h-24 place-items-center">
            <StatusPicker label="Status" options={statusOptions} value={status} onValueChange={setStatus} />
          </div>
        }
      />
      <BentoCell
        span={6}
        title="One command to install"
        description="It remembers which package manager you use."
        visual={<CodeTabs tabs={packageTabs({ install: "clsx tailwind-merge" })} />}
      />
    </BentoGrid>
  );
}
