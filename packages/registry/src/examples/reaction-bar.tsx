"use client";

import { useState } from "react";
import { CheckCircleIcon, ClockIcon, EyeIcon, GiftIcon, SunIcon, WrenchIcon } from "@phosphor-icons/react";
import { ReactionBar, applyReaction, type Reaction, type ReactionOption } from "@/components/reaction-bar";

const options: ReactionOption[] = [
  { id: "done", label: "Done", icon: CheckCircleIcon },
  { id: "looking", label: "Looking", icon: EyeIcon },
  { id: "good", label: "Good news", icon: SunIcon },
  { id: "time", label: "Need time", icon: ClockIcon },
  { id: "fix", label: "Can fix", icon: WrenchIcon },
  { id: "treat", label: "My treat", icon: GiftIcon },
];

type Post = { author: string; time: string; text: string; closed?: boolean; reactions: Reaction[] };

const initial: Post[] = [
  {
    author: "Maren Holt",
    time: "09:12",
    text: "The glaze firing finished early. Shelf three is safe to unload from two.",
    reactions: [
      { id: "looking", count: 3, names: ["Idris Vale", "Wilhelmina Featherstone-Abernathy, evening class", "Tove Lind"] },
      { id: "done", count: 1, mine: true, names: [] },
      { id: "good", count: 2, names: ["Tove Lind", "Callum Reyes"] },
    ],
  },
  { author: "Idris Vale", time: "09:20", text: "Can someone check the cracked shelf before class?", reactions: [] },
  {
    author: "Tove Lind",
    time: "09:31",
    text: "Forty mugs are packed for the harbour market.",
    reactions: [
      { id: "good", count: 5, mine: true, names: ["Maren Holt", "Idris Vale", "Callum Reyes", "Asha Bell"] },
      { id: "done", count: 2, names: ["Maren Holt", "Asha Bell"] },
      { id: "treat", count: 1, names: ["Callum Reyes"] },
      { id: "looking", count: 2, names: ["Idris Vale", "Asha Bell"] },
      { id: "time", count: 1, names: ["Wilhelmina Featherstone-Abernathy, evening class"] },
      { id: "fix", count: 1, names: ["Idris Vale"] },
    ],
  },
  {
    author: "Newsletter",
    time: "Mon",
    text: "Open studio is on Saturday from ten.",
    closed: true,
    reactions: [
      { id: "good", count: 1240, names: ["Asha Bell", "Tove Lind"] },
      { id: "looking", count: 86, names: ["Callum Reyes"] },
    ],
  },
];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function Example() {
  const [posts, setPosts] = useState(initial);
  const [offline, setOffline] = useState(false);

  async function save(time: string, id: string, on: boolean) {
    await wait(400);
    if (offline) throw new Error("No connection");
    setPosts((list) => list.map((post) => (post.time === time ? { ...post, reactions: applyReaction(post.reactions, id, on) } : post)));
  }

  return (
    <section aria-label="Kiln room" className="w-full max-w-md divide-y divide-border rounded-xl border border-border bg-card text-[13px]">
      <header className="flex items-center justify-between gap-3 px-4">
        <span className="min-w-0 truncate font-medium">Kiln room, Saltmarsh Pottery</span>
        <label className="flex h-11 shrink-0 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={offline} onChange={(event) => setOffline(event.target.checked)} className="size-4 accent-brand" />
          Go offline
        </label>
      </header>
      {posts.map((post) => (
        <article key={post.time} className="px-4 py-3">
          <p className="flex items-baseline gap-2">
            <span className="min-w-0 truncate font-medium">{post.author}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{post.time}</span>
            {post.closed && <span className="ml-auto shrink-0 text-xs text-muted-foreground">Closed</span>}
          </p>
          <p className="mt-0.5 mb-2 text-pretty">{post.text}</p>
          <ReactionBar label={`Reactions to ${post.author}, ${post.time}`} options={options} reactions={post.reactions} readOnly={post.closed} onToggle={(id, on) => save(post.time, id, on)} />
        </article>
      ))}
    </section>
  );
}
