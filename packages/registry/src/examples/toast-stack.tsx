"use client";

import { ToastProvider, useToast } from "@/components/toast-stack";

const button = "h-9 rounded-lg border border-input bg-card px-3.5 text-[13px] font-medium transition-colors hover:bg-accent";

function Buttons() {
  const { toast, promise } = useToast();
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" className={button} onClick={() => toast({ title: "Sailing archived", action: { label: "Undo", onClick: () => toast({ title: "Sailing restored", tone: "success" }) } })}>
        With undo
      </button>
      <button type="button" className={button} onClick={() => void promise(new Promise((resolve) => setTimeout(resolve, 1800)), { loading: "Publishing timetable", success: "Timetable published", error: "Timetable was not published" })}>
        Follow a promise
      </button>
      <button type="button" className={button} onClick={() => toast({ tone: "error", title: "Card declined", description: "Ask the passenger for another card." })}>
        Error
      </button>
    </div>
  );
}

export default function Example() {
  return (
    <ToastProvider>
      <Buttons />
    </ToastProvider>
  );
}
