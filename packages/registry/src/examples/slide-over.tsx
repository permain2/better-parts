"use client";

import { useState } from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { SlideOver } from "@/components/slide-over";

const sailings = [
  { id: "kiel", route: "Oslo to Kiel", departs: "14:30", vessel: "MS Havbris", spaces: 148 },
  { id: "hirtshals", route: "Larvik to Hirtshals", departs: "17:45", vessel: "MS Skagerrak", spaces: 212 },
  { id: "stromstad", route: "Sandefjord to Stromstad", departs: "20:10", vessel: "MS Oslofjord", spaces: 96 },
];

const field = "h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base font-normal outline-none focus-visible:border-ring focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring sm:text-[13px]";

export default function Example() {
  const [open, setOpen] = useState(false);
  const [sailing, setSailing] = useState(sailings[0]!);

  return (
    <>
      <ul className="w-full max-w-md divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-[13px]">
        {sailings.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => {
                setSailing(item);
                setOpen(true);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="w-10 text-muted-foreground tabular-nums">{item.departs}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{item.route}</span>
              <CaretRightIcon aria-hidden className="size-3.5 text-muted-foreground" />
            </button>
          </li>
        ))}
      </ul>
      <SlideOver
        open={open}
        onOpenChange={setOpen}
        title={`${sailing.route}, ${sailing.departs}`}
        description="Changes apply from the next departure"
        footer={
          <>
            <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg px-3 font-medium transition-colors hover:bg-accent">
              Cancel
            </button>
            <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-lg bg-primary px-3.5 font-medium text-primary-foreground transition-opacity hover:opacity-90">
              Save sailing
            </button>
          </>
        }
      >
        <div key={sailing.id} className="grid gap-4">
          <label className="grid gap-2 font-medium">
            Vessel
            <input defaultValue={sailing.vessel} className={field} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid min-w-0 gap-2 font-medium">
              Departs
              <input type="time" defaultValue={sailing.departs} className={field} />
            </label>
            <label className="grid min-w-0 gap-2 font-medium">
              Car spaces
              <input type="number" defaultValue={sailing.spaces} className={field} />
            </label>
          </div>
          <label className="grid gap-2 font-medium">
            Note to crew
            <textarea rows={4} defaultValue="Deck 3 ramp is closed until Friday." className={`${field} h-auto py-2.5`} />
          </label>
        </div>
      </SlideOver>
    </>
  );
}
