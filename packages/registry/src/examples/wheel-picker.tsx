"use client";

import { useEffect, useRef, useState } from "react";
import { WheelPicker, type WheelOption } from "@/components/wheel-picker";

const same = (label: string): WheelOption => ({ value: label, label });

const minutes = Array.from({ length: 12 }, (_, index) => same(String(index * 5).padStart(2, "0")));
/** The van is back at the bakery over lunch, so 12 is shown and skipped. */
const fullDay = Array.from({ length: 11 }, (_, index) => ({ ...same(String(index + 8).padStart(2, "0")), disabled: index === 4 }));

const days = [
  { id: "wed", label: "Wed 23 Dec", hours: fullDay, minutes },
  { id: "thu", label: "Thu 24 Dec", hours: [same("10")], minutes },
  { id: "fri", label: "Fri 25 Dec", hours: [], minutes: [] },
];

const places: WheelOption[] = [
  { value: "door", label: "Front door" },
  { value: "neighbour", label: "Neighbour at number 14, past the bins" },
  { value: "shed", label: "Garden shed" },
  { value: "porch", label: "Porch shelf" },
  { value: "gate", label: "Side gate" },
];

export default function Example() {
  const [day, setDay] = useState(days[0]!);
  const [hour, setHour] = useState("10");
  const [minute, setMinute] = useState("15");
  const [place, setPlace] = useState("shed");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [booked, setBooked] = useState(false);
  const [wheelsMoving, setWheelsMoving] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const closed = day.hours.length === 0;
  const onMovingChange = (moving: boolean) => setWheelsMoving((count) => count + (moving ? 1 : -1));

  function changeDay(next: (typeof days)[number]) {
    setDay(next);
    setError(undefined);
    setLoading(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setLoading(false), 700);
  }

  function book() {
    if (booked) setBooked(false);
    else if (Number(hour) >= 17) setError("Vans from 17:00 are full.");
    else setBooked(true);
  }

  return (
    <section className="w-full max-w-xl rounded-xl border border-border bg-card p-4 text-[13px] tabular-nums sm:p-5">
      <h2 className="text-base font-medium">Choose a delivery time</h2>
      <p className="text-muted-foreground">Oat and Anvil Bakery, two sourdough and one rye</p>

      <fieldset disabled={booked} className="mt-4 grid grid-cols-3 gap-2 disabled:opacity-50">
        <legend className="sr-only">Day</legend>
        {days.map((entry) => (
          <label
            key={entry.id}
            className="relative grid h-10 place-items-center rounded-lg border border-border font-medium transition-colors hover:bg-accent has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
          >
            <input type="radio" name="delivery-day" checked={entry.id === day.id} onChange={() => changeDay(entry)} className="sr-only" />
            {entry.label}
          </label>
        ))}
      </fieldset>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_1.6fr]">
        <WheelPicker
          label="Hour"
          options={day.hours}
          value={hour}
          onValueChange={(next) => {
            setHour(next);
            setError(undefined);
          }}
          onMovingChange={onMovingChange}
          loading={loading}
          disabled={booked}
          error={error}
          emptyText="No vans on Friday"
        />
        <WheelPicker label="Minute" options={day.minutes} value={minute} onValueChange={setMinute} onMovingChange={onMovingChange} loading={loading} disabled={booked} emptyText="No vans on Friday" />
        <WheelPicker label="Leave it at" options={places} value={place} onValueChange={setPlace} onMovingChange={onMovingChange} disabled={booked} className="col-span-2 sm:col-span-1" />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-muted-foreground">
          {booked ? `Booked for ${day.label} at ${hour}:${minute}` : closed ? "Closed on Friday" : "Free delivery"}
        </p>
        <button
          type="button"
          disabled={loading || closed || wheelsMoving > 0}
          onClick={book}
          className="h-10 rounded-lg bg-primary px-4 font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {booked ? "Change delivery" : closed ? "Pick another day" : `Deliver at ${hour}:${minute}`}
        </button>
      </div>
    </section>
  );
}
