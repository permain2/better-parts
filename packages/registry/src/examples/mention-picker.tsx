"use client";

import { useEffect, useRef, useState } from "react";
import { MentionPicker, MentionText, type Mentionable, type MentionValue } from "@/components/mention-picker";

const outside = { effect: "Not in this channel, won't be notified", reach: "blocked" } as const;
const notified = { effect: "Will be notified", reach: "alerts" } as const;
const linked = { effect: "Links the file, alerts nobody", reach: "silent" } as const;

const directory: Mentionable[] = [
  { id: "priya", kind: "person", name: "Priya Raman", nicknames: ["Pip"], handle: "priya", detail: "Head baker", ...notified },
  { id: "hannah-shop", kind: "person", name: "Hannah Lund", handle: "hannah", detail: "Shop manager", ...notified },
  { id: "early", kind: "team", name: "Early bakers", nicknames: ["Ovens"], detail: "Team of 14", effect: "Alerts 14 people", reach: "alerts" },
  { id: "costings", kind: "file", name: "Spring menu costings.xlsx", detail: "Menus", ...linked },
  { id: "hannah-van", kind: "person", name: "Hannah Lund", handle: "hlund", detail: "Van driver", ...outside },
  { id: "daniel", kind: "person", name: "Daniel Okafor", nicknames: ["Danno"], handle: "daniel", detail: "Pastry", ...notified },
  { id: "wilhelmina", kind: "person", name: "Wilhelmina Featherstonehaugh-Abernathy", nicknames: ["Billie"], handle: "wilhelmina", detail: "Accounts", ...notified },
  { id: "counter", kind: "team", name: "Shop counter", nicknames: ["Tills"], detail: "Team of 6", effect: "Alerts 6 people", reach: "alerts" },
  { id: "allergens", kind: "file", name: "Allergen sheet.pdf", detail: "Food safety", ...linked },
  { id: "tomasz", kind: "person", name: "Tomasz Baran", handle: "tomasz", detail: "Flour supplier", ...outside },
];

type Comment = { id: number; author: string; initials: string; time: string; value: MentionValue };

const first: Comment[] = [{ id: 1, author: "Daniel Okafor", initials: "DO", time: "09:12", value: ["The rhubarb tart is costed. Who signs off the flour order?"] }];

const speeds = ["Ready", "Slow", "Offline"] as const;

export default function Example() {
  const [comments, setComments] = useState(first);
  const [draft, setDraft] = useState<MentionValue>([]);
  const [speed, setSpeed] = useState<(typeof speeds)[number]>("Ready");
  const [search, setSearch] = useState<"idle" | "loading" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Stands in for a remote directory.
  function answer(result: "idle" | "failed", ms: number) {
    clearTimeout(timer.current);
    setSearch("loading");
    timer.current = setTimeout(() => setSearch(result), ms);
  }

  function look(query: string | null) {
    clearTimeout(timer.current);
    if (query === null || speed === "Ready") setSearch("idle");
    else if (speed === "Slow") answer("idle", 1100);
    else answer("failed", 400);
  }

  return (
    <div className="grid w-full max-w-xl gap-2 text-[13px]">
      <section aria-label="Spring menu" className="min-w-0 rounded-xl border border-border bg-card">
        <header className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="truncate font-medium">Spring menu</h2>
          <p className="shrink-0 text-xs text-muted-foreground tabular-nums">Private channel, 22 people</p>
        </header>
        <ul aria-label="Comments" className="grid gap-4 p-4 pb-2">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-2.5">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-card text-[11px] font-medium text-muted-foreground">
                {comment.initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2">
                  <span className="truncate font-medium">{comment.author}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{comment.time}</span>
                </p>
                <p className="mt-0.5 leading-6 break-words whitespace-pre-wrap">
                  <MentionText value={comment.value} />
                </p>
              </div>
            </li>
          ))}
        </ul>
        <div className="p-3">
          <MentionPicker
            label="Comment"
            value={draft}
            onValueChange={setDraft}
            items={directory}
            onQueryChange={look}
            loading={search === "loading"}
            error={search === "failed" ? "The directory did not answer." : undefined}
            onRetry={() => {
              setSpeed("Ready");
              answer("idle", 700);
            }}
            onSubmit={(value) => {
              setComments((list) => [...list.slice(-2), { id: list.at(-1)!.id + 1, author: "You", initials: "YO", time: "Now", value }]);
              setDraft([]);
            }}
          />
        </div>
      </section>

      <div role="radiogroup" aria-label="Directory" className="flex items-center gap-1 pl-4 text-xs text-muted-foreground">
        <span aria-hidden className="mr-1">
          Directory
        </span>
        {speeds.map((name) => (
          <label key={name} className="relative flex h-10 min-w-10 items-center justify-center transition-colors hover:text-foreground">
            <input type="radio" name="mention-directory" checked={speed === name} onChange={() => setSpeed(name)} className="peer sr-only" />
            <span className="flex h-7 items-center rounded-md px-2.5 peer-checked:bg-accent peer-checked:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-ring">{name}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
