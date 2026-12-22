"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { CheckCircleIcon, CircleNotchIcon, InfoIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

type Tone = "info" | "success" | "error" | "loading";

export type ToastInput = {
  title: string;
  description?: ReactNode;
  tone?: Tone;
  /** One short action, usually Undo. The toast closes after it runs. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds on screen. Loading toasts stay until they are updated. */
  duration?: number;
};

type ToastItem = ToastInput & { id: number; leaving?: boolean };

type ToastApi = {
  toast: (input: ToastInput) => number;
  update: (id: number, input: ToastInput) => void;
  dismiss: (id: number) => void;
  /** Shows one toast that follows a promise from pending to settled. */
  promise: <T>(work: Promise<T>, copy: { loading: string; success: string; error: string }) => Promise<T>;
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast() {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>.");
  return api;
}

const icons = {
  info: { icon: InfoIcon, className: "text-muted-foreground" },
  success: { icon: CheckCircleIcon, className: "text-success" },
  error: { icon: WarningCircleIcon, className: "text-destructive" },
  loading: { icon: CircleNotchIcon, className: "animate-spin text-muted-foreground" },
} as const;

const VISIBLE = 3;

export function ToastProvider({ children, className }: { children: ReactNode; className?: string }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [expanded, setExpanded] = useState(false);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
    setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 220);
  }, []);

  const api = useMemo<ToastApi>(() => {
    const toast: ToastApi["toast"] = (input) => {
      const id = nextId.current++;
      setToasts((list) => [{ ...input, id }, ...list].slice(0, 6));
      return id;
    };
    const update: ToastApi["update"] = (id, input) =>
      setToasts((list) => list.map((item) => (item.id === id ? { ...input, id } : item)));
    return {
      toast,
      update,
      dismiss,
      async promise(work, copy) {
        const id = toast({ title: copy.loading, tone: "loading" });
        try {
          const value = await work;
          update(id, { title: copy.success, tone: "success" });
          return value;
        } catch (error) {
          update(id, { title: copy.error, tone: "error" });
          throw error;
        }
      },
    };
  }, [dismiss]);

  return (
    <ToastContext value={api}>
      {children}
      <section
        data-slot="toast-stack"
        aria-label="Notifications"
        aria-live="polite"
        onPointerEnter={() => setExpanded(true)}
        onPointerLeave={() => setExpanded(false)}
        onFocus={() => setExpanded(true)}
        onBlur={() => setExpanded(false)}
        className={cn(
          "fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-sm flex-col-reverse sm:right-5 sm:bottom-5 sm:left-auto sm:w-88",
          toasts.length === 0 && "pointer-events-none",
          className,
        )}
      >
        {toasts.map((item, index) => (
          <Toast key={item.id} item={item} index={index} expanded={expanded} onDismiss={dismiss} />
        ))}
      </section>
    </ToastContext>
  );
}

function Toast({ item, index, expanded, onDismiss }: { item: ToastItem; index: number; expanded: boolean; onDismiss: (id: number) => void }) {
  const tone = item.tone ?? "info";
  const { icon: Icon, className: toneClass } = icons[tone];
  const [drag, setDrag] = useState<{ from: number; x: number } | null>(null);
  const remaining = useRef(item.duration ?? 5000);

  useEffect(() => {
    remaining.current = item.duration ?? 5000;
  }, [item.duration, item.title]);

  // Reading time pauses while the stack is open and resumes where it stopped.
  useEffect(() => {
    if (expanded || tone === "loading" || item.leaving) return;
    const started = Date.now();
    const timer = setTimeout(() => onDismiss(item.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(1200, remaining.current - (Date.now() - started));
    };
  }, [expanded, tone, item.id, item.title, item.leaving, onDismiss]);

  const offset = drag ? Math.max(0, drag.x - drag.from) : 0;
  const stacked = !expanded && index > 0;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      inert={stacked}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if ((event.target as HTMLElement).closest("button")) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ from: event.clientX, x: event.clientX });
      }}
      onPointerMove={(event) => drag && setDrag({ ...drag, x: event.clientX })}
      onPointerUp={() => {
        if (offset > 90) onDismiss(item.id);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
      style={{
        zIndex: 10 - index,
        // Collapsed toasts overlap: each one peeks 10px above the one in front.
        marginBottom: index === 0 ? 0 : expanded ? 8 : -46,
        maxHeight: stacked ? 56 : undefined,
        transform: `translate(${item.leaving ? 32 : offset}px, 0) scale(${stacked ? 1 - index * 0.04 : 1})`,
        opacity: item.leaving || (stacked && index >= VISIBLE) ? 0 : 1 - offset / 320,
      }}
      className={cn(
        "relative flex min-h-14 w-full touch-pan-y items-start gap-2.5 rounded-xl border border-border bg-popover py-3 pr-2 pl-3.5 text-[13px] text-popover-foreground shadow-pop select-none",
        !drag && "transition-[transform,opacity,margin] duration-200 ease-[var(--ease-out-quint)]",
        "starting:translate-y-6 starting:opacity-0",
      )}
    >
      <Icon aria-hidden weight={tone === "loading" ? "bold" : "fill"} className={cn("mt-0.5 size-4 shrink-0", toneClass)} />
      <div className="min-w-0 flex-1 self-center">
        <p className="font-medium">{item.title}</p>
        {item.description && <div className="mt-0.5 text-pretty text-muted-foreground">{item.description}</div>}
      </div>
      {item.action && (
        <button
          type="button"
          onClick={() => {
            item.action?.onClick();
            onDismiss(item.id);
          }}
          className="h-8 shrink-0 self-center rounded-lg px-2.5 font-medium transition-colors hover:bg-accent"
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => onDismiss(item.id)}
        className="grid size-8 shrink-0 place-items-center self-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <XIcon aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}
