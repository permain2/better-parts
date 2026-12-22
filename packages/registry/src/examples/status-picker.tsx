"use client";

import { useState } from "react";
import { StatusPicker, priorityOptions, statusOptions, type PriorityValue, type StatusValue } from "@/components/status-picker";

export default function Example() {
  const [status, setStatus] = useState<StatusValue>("doing");
  const [priority, setPriority] = useState<PriorityValue>("high");

  return (
    <div className="flex w-full max-w-sm items-center gap-2 rounded-xl border border-border bg-card p-3 text-[13px]">
      <StatusPicker variant="icon" label="Priority" options={priorityOptions} value={priority} onValueChange={setPriority} />
      <span className="min-w-0 flex-1 truncate font-medium">Refund partial crossings</span>
      <StatusPicker label="Status" options={statusOptions} value={status} onValueChange={setStatus} align="end" />
    </div>
  );
}
