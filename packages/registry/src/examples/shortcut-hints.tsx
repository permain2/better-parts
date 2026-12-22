"use client";

import { useEffect, useState, type FormEvent } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { ShortcutHints, isMac, shortcut } from "@/components/shortcut-hints";
import { useModalDialog } from "@/hooks/use-modal-dialog";

type Job = { id: string; bike: string; customer: string; price: number; note: string; part?: string };

const initial: Job[] = [
  { id: "214", bike: "Town bike, rear wheel rubs", customer: "Maeve Holloway", price: 48, note: "Wheel trued. Brake pads have about a month left." },
  { id: "215", bike: "Cargo bike with a slipping chain and a loose child seat", customer: "Idris Penhale", price: 95, note: "Chain is worn past the limit.", part: "Chain" },
  { id: "217", bike: "Folding bike, flat front tyre", customer: "Tove Lindqvist", price: 22, note: "", part: "Inner tube" },
];

const quiet = "h-10 rounded-lg border border-input bg-card px-3 font-medium transition-colors enabled:hover:bg-accent disabled:text-muted-foreground disabled:opacity-60 aria-disabled:text-muted-foreground";

export default function Example() {
  const [jobs, setJobs] = useState(initial);
  const [currentId, setCurrentId] = useState(initial[0]!.id);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [shared, setShared] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pricing, setPricing] = useState(false);
  const [price, setPrice] = useState("");
  const [holdKey, setHoldKey] = useState("Ctrl");
  const { ref, ...dialogProps } = useModalDialog(pricing, setPricing);
  const job = jobs.find((item) => item.id === currentId) ?? jobs[0];

  useEffect(() => setHoldKey(isMac() ? "⌘" : "Ctrl"), []);

  function patch(change: Partial<Job>) {
    setJobs((list) => list.map((item) => (item.id === job?.id ? { ...item, ...change } : item)));
  }

  function saveNote() {
    if (saving) return;
    setSaving(true);
    setStatus("");
    setTimeout(() => {
      setSaving(false);
      setStatus("Note saved");
    }, 1200);
  }

  function finish(told: boolean) {
    if (!job) return;
    setJobs((list) => list.filter((item) => item.id !== job.id));
    setStatus(told ? `Job ${job.id} is ready, ${job.customer} has a text` : `Job ${job.id} is ready`);
  }

  function savePrice(event: FormEvent) {
    event.preventDefault();
    patch({ price: Number(price) });
    setPricing(false);
    setStatus(`Price is now £${Number(price)}`);
  }

  return (
    <div className="@container w-full max-w-2xl text-[13px]">
      <ShortcutHints
        onProblem={({ shortcut: keys, buttons }) => setProblem(`${keys} is on ${buttons.map((button) => button.textContent).join(" and ")}, so it runs neither.`)}
      />

      <section aria-label="Repairs" className="overflow-hidden rounded-xl border border-border bg-card">
        <header className="flex h-12 items-center gap-2 border-b border-border px-4">
          <h2 className="font-medium">Fennel Lane Cycles</h2>
          <span className="text-muted-foreground tabular-nums">{jobs.length} waiting</span>
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground [@media(pointer:coarse)]:hidden">
            Hold <kbd className="rounded-md border border-border px-1.5 py-0.5 font-sans text-[11px]">{holdKey}</kbd> for shortcuts
          </span>
        </header>

        {job ? (
          <div className="grid grid-cols-1 @xl:grid-cols-[14rem_minmax(0,1fr)]">
            <ul aria-label="Queue" className="grid content-start gap-1 border-b border-border p-2 @xl:border-r @xl:border-b-0">
              {jobs.map((item, index) => (
                <li key={item.id} className="min-w-0">
                  <button
                    type="button"
                    aria-current={item.id === job.id || undefined}
                    aria-keyshortcuts={shortcut(String(index + 1))}
                    onClick={() => setCurrentId(item.id)}
                    className="block h-14 w-full rounded-md px-2.5 text-left transition-colors hover:bg-accent aria-[current]:bg-brand-soft"
                  >
                    <span className="block truncate font-medium">{item.bike}</span>
                    <span className="block truncate text-xs text-muted-foreground">{item.customer}</span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="min-w-0">
              <div className="grid gap-3 p-4">
                <div className="flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-medium" title={job.bike}>
                      {job.bike}
                    </h3>
                    <p className="mt-0.5 text-muted-foreground tabular-nums">
                      Job {job.id}, {job.part ? `needs: ${job.part.toLowerCase()}` : "no parts needed"}
                    </p>
                  </div>
                  <span className="text-sm font-medium tabular-nums">£{job.price}</span>
                </div>
                <textarea
                  aria-label="Workshop note"
                  rows={3}
                  value={job.note}
                  onChange={(event) => patch({ note: event.target.value })}
                  placeholder="What did you find?"
                  className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground sm:text-[13px]"
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-busy={saving || undefined} aria-disabled={saving || undefined} aria-keyshortcuts={shortcut("S")} onClick={saveNote} className={`${quiet} min-w-24`}>
                    {saving ? "Saving" : "Save note"}
                  </button>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-keyshortcuts={shortcut("U")}
                    onClick={() => {
                      setPrice(String(job.price));
                      setPricing(true);
                    }}
                    className={quiet}
                  >
                    Update price
                  </button>
                  <button
                    type="button"
                    disabled={!job.part}
                    aria-keyshortcuts={shortcut(shared ? "S" : "O")}
                    onClick={() => {
                      setStatus(`${job.part} ordered for job ${job.id}`);
                      patch({ part: undefined });
                    }}
                    className={quiet}
                  >
                    Order part
                  </button>
                </div>
              </div>
              <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">
                <button type="button" aria-keyshortcuts={shortcut("Shift+E")} onClick={() => finish(true)} className={quiet}>
                  Mark ready and text
                </button>
                <button type="button" aria-keyshortcuts={shortcut("E")} onClick={() => finish(false)} className="h-10 rounded-lg bg-primary px-3 font-medium text-primary-foreground transition-opacity hover:opacity-90">
                  Mark as ready
                </button>
              </footer>
            </div>
          </div>
        ) : (
          <div className="px-4 py-14 text-center">
            <p className="font-medium">Every bike is ready</p>
            <p className="mt-1 text-muted-foreground">No shortcuts here, so holding the key shows nothing.</p>
            <button type="button" onClick={() => setJobs(initial)} className={`${quiet} mt-4`}>
              Bring the jobs back
            </button>
          </div>
        )}
      </section>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 px-1 text-muted-foreground">
        <label className="flex min-h-10 cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={shared}
            onChange={(event) => {
              setShared(event.target.checked);
              setProblem(null);
            }}
            className="size-4 accent-primary"
          />
          Give two buttons the same shortcut
        </label>
        <p role="status" className="flex min-h-5 min-w-0 items-center gap-1.5 tabular-nums">
          {problem && <WarningCircleIcon aria-hidden weight="fill" className="size-3.5 shrink-0 text-warning" />}
          {problem ?? status}
        </p>
      </div>

      <dialog
        ref={ref}
        {...dialogProps}
        aria-label="Update price"
        className="m-auto w-[calc(100%-1.5rem)] max-w-xs rounded-xl border border-border bg-popover p-0 text-[13px] text-popover-foreground shadow-pop backdrop:bg-black/30 dark:backdrop:bg-black/55"
      >
        <form onSubmit={savePrice}>
          <div className="grid gap-2 p-4">
            <label htmlFor="repair-price" className="font-medium">
              Price in pounds
            </label>
            <input
              id="repair-price"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{1,4}"
              title="Whole pounds, up to 9999"
              autoComplete="off"
              required
              value={price}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setPrice(event.target.value)}
              className="h-10 rounded-lg border border-input bg-background px-3 text-base tabular-nums sm:text-[13px]"
            />
          </div>
          <footer className="flex justify-end gap-2 border-t border-border px-4 py-3">
            <button type="button" onClick={() => setPricing(false)} className="h-10 rounded-lg px-3 font-medium transition-colors hover:bg-accent">
              Cancel
            </button>
            <button type="submit" aria-keyshortcuts={shortcut("S")} className="h-10 rounded-lg bg-primary px-3 font-medium text-primary-foreground transition-opacity hover:opacity-90">
              Save price
            </button>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
