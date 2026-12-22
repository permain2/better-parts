"use client";

import { useEffect, useState } from "react";
import { DeployTimeline, type DeployStage } from "@/components/deploy-timeline";

const script: { id: string; label: string; ticks: number; log: string[] }[] = [
  { id: "install", label: "Install", ticks: 2, log: ["Lockfile is up to date", "Packages: +412", "Done in 6.1s"] },
  { id: "build", label: "Build", ticks: 4, log: ["Compiling 38 routes", "Collecting page data", "Generating static pages (24/24)", "First load JS 104 kB"] },
  { id: "checks", label: "Checks", ticks: 3, log: ["Types passed", "214 tests passed", "Accessibility passed"] },
  { id: "promote", label: "Promote", ticks: 1, log: ["Alias assigned to production"] },
];

const TICK = 900;
const finished = script.reduce((sum, stage) => sum + stage.ticks, 0);

export default function Example() {
  const [tick, setTick] = useState(4);
  const [startedAt, setStartedAt] = useState(0);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    setStartedAt(Date.now() - 4 * TICK);
  }, []);

  useEffect(() => {
    if (tick >= finished || stopped) return;
    const timer = setTimeout(() => setTick(tick + 1), TICK);
    return () => clearTimeout(timer);
  }, [tick, stopped]);

  let offset = 0;
  const stages: DeployStage[] = script.map((stage) => {
    const start = offset;
    offset += stage.ticks;
    const state = tick >= offset ? "passed" : tick >= start ? (stopped ? "failed" : "running") : "waiting";
    const soFar = stage.log.slice(0, tick - start + 1);
    const lines = state === "running" ? soFar : state === "failed" ? [...soFar, "Error: stopped before it finished"] : stage.log;
    return {
      id: stage.id,
      label: stage.label,
      state,
      seconds: state === "passed" ? stage.ticks * 7 : state === "failed" ? 4 : undefined,
      startedAt: startedAt + start * TICK,
      log: state === "waiting" ? undefined : lines,
    };
  });

  const restart = () => {
    setTick(0);
    setStopped(false);
    setStartedAt(Date.now());
  };

  return (
    <div className="w-full max-w-lg">
      <DeployTimeline
        deployment={{ title: "Show deck height before payment", environment: "Production", branch: "ada/deck-height", commit: "9f3c1ae", author: "Ada Nwosu", url: "#deploy-timeline", stages }}
        onRollback={restart}
        onRetry={restart}
        onCancel={() => setStopped(true)}
      />
    </div>
  );
}
