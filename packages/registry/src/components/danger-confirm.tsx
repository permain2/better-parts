"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { CircleNotchIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { cn } from "@/lib/utils";

export type DangerAction = {
  id: string;
  title: string;
  description: ReactNode;
  /** The verb on the button, repeated in the dialog: "Delete workspace". */
  button: string;
  /** What the person types to unlock the button. Leave out for a plain confirm. */
  phrase?: string;
  /** Concrete consequences, one short line each. */
  consequences?: string[];
  /** Throw an Error to keep the dialog open and show its message. */
  onConfirm: () => Promise<void> | void;
};

export function DangerZone({ actions, title = "Danger zone", className }: { actions: DangerAction[]; title?: string; className?: string }) {
  const [active, setActive] = useState<DangerAction | null>(null);
  const [open, setOpen] = useState(false);

  return (
    <section data-slot="danger-zone" className={cn("@container text-[13px]", className)}>
      <h2 className="mb-2.5 text-sm font-medium">{title}</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {actions.map((action) => (
          <li key={action.id} className="flex flex-col gap-3 p-4 @md:flex-row @md:items-center @md:gap-6">
            <div className="min-w-0 flex-1">
              <h3 className="font-medium">{action.title}</h3>
              <p className="mt-0.5 text-pretty text-muted-foreground">{action.description}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActive(action);
                setOpen(true);
              }}
              className="h-9 shrink-0 rounded-lg border border-input px-3 font-medium text-destructive transition-colors hover:border-destructive hover:bg-destructive-soft"
            >
              {action.button}
            </button>
          </li>
        ))}
      </ul>
      {active && <DangerConfirm action={active} open={open} onOpenChange={setOpen} />}
    </section>
  );
}

export function DangerConfirm({ action, open, onOpenChange }: { action: DangerAction; open: boolean; onOpenChange: (open: boolean) => void }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Closing is blocked while the action runs, so its result is never missed.
  const { ref, ...dialogProps } = useModalDialog(open, (next) => !busy && onOpenChange(next));
  const unlocked = !action.phrase || typed.trim() === action.phrase;

  useEffect(() => {
    if (!open) return;
    setTyped("");
    setError(null);
  }, [open, action.id]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!unlocked || busy) return;
    setBusy(true);
    setError(null);
    try {
      await action.onConfirm();
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "That did not work. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      {...dialogProps}
      data-slot="danger-confirm"
      aria-labelledby={`${id}-title`}
      className={cn(
        "m-auto w-[calc(100%-1.5rem)] max-w-md rounded-xl border border-border bg-popover p-0 text-[13px] text-popover-foreground shadow-pop",
        "scale-[0.98] opacity-0 transition-[opacity,scale,display,overlay] duration-150 ease-[var(--ease-out-quint)] transition-discrete open:scale-100 open:opacity-100 starting:open:scale-[0.98] starting:open:opacity-0",
        "backdrop:bg-transparent backdrop:transition-[background-color] backdrop:duration-150 open:backdrop:bg-black/30 dark:open:backdrop:bg-black/55",
      )}
    >
      <form onSubmit={onSubmit}>
        <div className="p-5">
          <h2 id={`${id}-title`} className="text-base font-medium">
            {action.title}
          </h2>
          {action.consequences ? (
            <ul className="mt-2 grid gap-1.5 text-muted-foreground">
              {action.consequences.map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden className="mt-[0.7em] h-px w-2 shrink-0 bg-muted-foreground" />
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-pretty text-muted-foreground">{action.description}</p>
          )}
          {action.phrase && (
            <div className="mt-4 grid gap-2">
              <label htmlFor={`${id}-phrase`}>
                Type <span className="font-mono font-medium select-all">{action.phrase}</span> to confirm
              </label>
              <input
                id={`${id}-phrase`}
                autoFocus
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={busy}
                className="h-10 rounded-lg border border-input bg-background px-3 font-mono text-base outline-none focus-visible:border-ring focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring sm:text-[13px]"
              />
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 flex items-start gap-1.5 text-destructive">
              <WarningCircleIcon aria-hidden weight="fill" className="mt-0.5 size-3.5 shrink-0" />
              {error}
            </p>
          )}
        </div>
        <footer className="flex justify-end gap-2 border-t border-border p-3">
          <button type="button" disabled={busy} onClick={() => onOpenChange(false)} className="h-9 rounded-lg px-3 font-medium transition-colors hover:bg-accent disabled:opacity-50">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!unlocked || busy}
            className="flex h-9 items-center gap-2 rounded-lg bg-destructive px-3 font-medium text-destructive-foreground transition-[opacity,scale,background-color] enabled:hover:opacity-90 enabled:active:scale-[0.985] disabled:bg-muted disabled:text-muted-foreground"
          >
            {busy && <CircleNotchIcon aria-hidden className="size-3.5 animate-spin" />}
            {action.button}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
