"use client";

import { useEffect, useState } from "react";
import { ScrubField } from "@/components/scrub-field";

type Pass = {
  width: number;
  angle: number;
  opacity: number;
  radius: number | null;
  /** Text size of the three lines on the pass. */
  sizes: number[];
  gap: number;
};

const saved: Pass = { width: 200, angle: 0, opacity: 90, radius: null, sizes: [20, 12, 14], gap: 6 };
const lines = ["Skerry", "Car deck, 08:40", "Lane 4"];
const buttonClass = "h-10 rounded-lg px-3 font-medium transition-colors enabled:hover:bg-accent disabled:text-muted-foreground sm:h-8";

export default function Example() {
  const [pass, setPass] = useState(saved);
  const [past, setPast] = useState<{ label: string; pass: Pass }[]>([]);
  const [punched, setPunched] = useState(false);
  const [loading, setLoading] = useState(false);
  const height = Math.round(pass.width * 0.6);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => {
      setPass(saved);
      setPast([]);
      setLoading(false);
    }, 1200);
    return () => clearTimeout(timer);
  }, [loading]);

  const bind = <Key extends keyof Pass>(key: Key, label: string) => ({
    label,
    loading,
    value: pass[key],
    onValueChange: (value: Pass[Key]) => setPass((current) => ({ ...current, [key]: value })),
    onValueCommit: (_value: Pass[Key], before: Pass[Key]) => setPast((current) => [...current, { label, pass: { ...pass, [key]: before } }]),
  });

  const last = past.at(-1);
  function undo() {
    if (!last) return;
    setPass(last.pass);
    setPast(past.slice(0, -1));
  }

  return (
    <section aria-label="Boarding pass editor" className="grid w-full overflow-hidden rounded-xl border border-border bg-card text-[13px] sm:grid-cols-[1fr_20rem]">
      <div className="grid h-60 min-w-0 place-items-center overflow-hidden bg-muted sm:h-auto">
        <div
          className="relative grid shrink-0 content-center gap-1 overflow-hidden border border-input bg-card px-4 leading-tight dark:bg-accent"
          style={{ width: pass.width, height, rotate: `${pass.angle}deg`, opacity: pass.opacity / 100, borderRadius: pass.radius ?? 0 }}
        >
          {lines.map((line, index) => (
            <span key={line} className={index === 0 ? "truncate font-semibold" : "truncate text-muted-foreground"} style={{ fontSize: pass.sizes[index] }}>
              {line}
            </span>
          ))}
          {punched && (
            <span aria-hidden className="absolute inset-x-2 bottom-1.5 flex overflow-hidden" style={{ gap: pass.gap }}>
              {Array.from({ length: 48 }, (_, index) => (
                <span key={index} className="size-1.5 shrink-0 rounded-full bg-input" />
              ))}
            </span>
          )}
        </div>
      </div>

      <div className="min-w-0 border-t border-border sm:border-t-0 sm:border-l">
        <div className="grid gap-1.5 p-3">
          <ScrubField {...bind("width", "Width")} unit="px" min={160} max={320} />
          <ScrubField label="Height" value={height} onValueChange={() => {}} unit="px" readOnly loading={loading} />
          <ScrubField {...bind("angle", "Angle")} unit="°" min={-45} max={45} />
          <ScrubField {...bind("opacity", "Opacity")} unit="%" min={0} max={100} />
          <ScrubField {...bind("radius", "Corner radius")} unit="px" min={0} max={60} startFrom={8} />
          <ScrubField {...bind("sizes", "Text size")} unit="px" min={8} max={40} />
          <label className="flex h-11 items-center gap-2 pl-2.5 sm:h-8">
            <input type="checkbox" checked={punched} onChange={(event) => setPunched(event.target.checked)} className="size-4 accent-primary" />
            Punched holes
          </label>
          <ScrubField {...bind("gap", "Distance between holes")} unit="px" min={2} max={24} disabled={!punched} />
        </div>
        <footer className="flex items-center gap-1 border-t border-border p-1.5">
          <p className="min-w-0 flex-1 truncate pl-4 text-xs text-muted-foreground">{last ? `Changed: ${last.label}` : "Drag a label or type a sum"}</p>
          <button type="button" disabled={loading} onClick={() => setLoading(true)} className={buttonClass}>
            Reload
          </button>
          <button type="button" disabled={!last || loading} onClick={undo} className={buttonClass}>
            Undo
          </button>
        </footer>
      </div>
    </section>
  );
}
