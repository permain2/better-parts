"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { CheckCircleIcon, CodeIcon, FileTextIcon, InfoIcon, ListBulletsIcon, PlusIcon } from "@phosphor-icons/react";
import { SlashMenu, type SlashInsert, type SlashItem } from "@/components/slash-menu";
import { cn } from "@/lib/utils";

type Kind = "text" | "heading" | "subheading" | "quote" | "todo" | "bullet" | "number" | "callout" | "code" | "recipe";
type Block = { id: string; kind: Kind; text: string; done?: boolean };
type Spot = { id: string; caret: number };
type Moment = { blocks: Block[]; spot: Spot | null };

/** Headings and numbers read faster as letters than as pictures. */
const glyph = (text: string, look = "text-[11px]") =>
  function Glyph({ className }: { className?: string }) {
    return <span className={cn("grid place-items-center font-semibold tabular-nums", look, className)}>{text}</span>;
  };

const local: SlashItem[] = [
  { id: "text", label: "Text", group: "Basics", icon: glyph("T"), aliases: ["paragraph", "plain"] },
  { id: "heading", label: "Heading 1", group: "Basics", icon: glyph("H1"), aliases: ["h1", "title"] },
  { id: "subheading", label: "Heading 2", group: "Basics", icon: glyph("H2"), aliases: ["h2", "subtitle"] },
  // The mark hangs at the top of its line, so it is set larger and moved down.
  { id: "quote", label: "Quote", group: "Basics", icon: glyph("\u201D", "translate-y-1 text-xl leading-none"), aliases: ["citation"] },
  { id: "todo", label: "Checklist", group: "Lists", icon: CheckCircleIcon, aliases: ["todo", "to do", "task"] },
  { id: "bullet", label: "Bulleted list", group: "Lists", icon: ListBulletsIcon, aliases: ["unordered", "ul"] },
  { id: "number", label: "Numbered list", group: "Lists", icon: glyph("1."), aliases: ["ordered", "ol", "steps"] },
  { id: "callout", label: "Callout", group: "More", icon: InfoIcon, aliases: ["note", "tip", "info"], hint: "Boxed note" },
  { id: "code", label: "Code", group: "More", icon: CodeIcon, aliases: ["snippet", "monospace"] },
];

const recipes: SlashItem[] = [
  { id: "recipe-buns", label: "Cardamom buns", group: "Recipes", icon: FileTextIcon, aliases: ["pastry"] },
  { id: "recipe-rye", label: "Rye loaf with caraway and sunflower seeds, double batch", group: "Recipes", icon: FileTextIcon, aliases: ["bread"] },
  { id: "recipe-white", label: "White sourdough, 900 g", group: "Recipes", icon: FileTextIcon, aliases: ["bread", "levain"] },
];

const initial: Block[] = [
  { id: "intro", kind: "text", text: "Doors open at 7:30. The market stall takes rolls and/or loaves, so rye goes in first." },
  { id: "flour", kind: "todo", text: "Order rye flour from the mill", done: true },
  { id: "van", kind: "todo", text: "Book the van for 6:15" },
  { id: "empty", kind: "text", text: "" },
  { id: "oven", kind: "subheading", text: "Oven" },
  { id: "deck", kind: "code", text: "deck_1 = 240 C / 35 min" },
];

const names: Record<Kind, string> = { text: "Text", heading: "Heading 1", subheading: "Heading 2", quote: "Quote", todo: "Checklist item", bullet: "Bulleted item", number: "Numbered item", callout: "Callout", code: "Code", recipe: "Recipe" };
const looks: Partial<Record<Kind, string>> = {
  heading: "text-xl leading-7 font-semibold tracking-tight sm:text-xl",
  subheading: "font-semibold sm:text-base",
  code: "font-mono sm:text-[13px]",
  recipe: "font-medium",
};
const boxes: Partial<Record<Kind, string>> = {
  quote: "my-1 border-l-2 border-foreground pl-3",
  callout: "my-1 rounded-lg bg-muted pr-3 pl-2",
  code: "my-1 rounded-lg bg-muted px-3",
};
const lists: Kind[] = ["todo", "bullet", "number"];

/** What stands in front of a block: a checkbox, a bullet, a number or an icon. */
function Marker({ block, step, onDone }: { block: Block; step: number; onDone: (done: boolean) => void }) {
  if (block.kind === "todo") {
    return (
      <label className="-ml-3 grid size-10 shrink-0 place-items-center">
        <input type="checkbox" aria-label={`Done: ${block.text || "new item"}`} checked={block.done ?? false} onChange={(event) => onDone(event.target.checked)} className="size-4 accent-brand" />
      </label>
    );
  }
  if (block.kind === "bullet" || block.kind === "number") {
    return (
      <span aria-hidden className="w-7 shrink-0 py-2 text-base leading-6 text-muted-foreground tabular-nums sm:text-sm sm:leading-6">
        {block.kind === "number" ? `${step}.` : "\u2022"}
      </span>
    );
  }
  if (block.kind !== "callout" && block.kind !== "recipe") return null;
  const Icon = block.kind === "callout" ? InfoIcon : FileTextIcon;
  return (
    <span aria-hidden className="grid h-10 w-7 shrink-0 place-items-center text-muted-foreground">
      <Icon className="size-4" />
    </span>
  );
}

export default function Example() {
  const [blocks, setBlocks] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [loaded, setLoaded] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const loading = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fields = useRef(new Map<string, HTMLTextAreaElement>());
  const goTo = useRef<Spot | null>(null);
  const past = useRef<Moment[]>([]);
  const future = useRef<Moment[]>([]);
  /** The block being typed in. Its letters undo together. */
  const typing = useRef<string | null>(null);

  useLayoutEffect(() => {
    const spot = goTo.current;
    goTo.current = null;
    const field = spot && fields.current.get(spot.id);
    if (!field) return;
    field.focus();
    field.setSelectionRange(spot.caret, spot.caret);
  }, [blocks]);

  function here(): Spot | null {
    for (const [id, field] of fields.current) if (field === document.activeElement) return { id, caret: field.selectionStart };
    return null;
  }

  function change(next: Block[], spot: Spot | null, before: Spot | null = here()) {
    past.current.push({ blocks, spot: before });
    future.current = [];
    typing.current = null;
    goTo.current = spot;
    setBlocks(next);
  }

  function travel(from: Moment[], to: Moment[]) {
    const moment = from.pop();
    if (!moment) return;
    to.push({ blocks, spot: here() });
    typing.current = null;
    goTo.current = moment.spot;
    setBlocks(moment.blocks);
  }

  function edit(block: Block, text: string) {
    if (typing.current !== block.id) past.current.push({ blocks, spot: { id: block.id, caret: block.text.length } });
    typing.current = block.id;
    future.current = [];
    setBlocks(blocks.map((entry) => (entry.id === block.id ? { ...entry, text } : entry)));
  }

  function insert(block: Block, item: SlashItem, { text, caret, typed }: SlashInsert) {
    const recipe = item.id.startsWith("recipe-");
    const kind = recipe ? "recipe" : (item.id as Kind);
    const before = { id: block.id, caret: typed.caret };
    if (caret === 0 && (!recipe || !text)) {
      const own = recipe ? item.label : text;
      return change(blocks.map((entry) => (entry.id === block.id ? { id: block.id, kind, text: own } : entry)), { id: block.id, caret: recipe ? own.length : 0 }, before);
    }
    // In the middle of a sentence the sentence stays, and the block goes under it.
    const added: Block = { id: crypto.randomUUID(), kind, text: recipe ? item.label : "" };
    change(blocks.flatMap((entry) => (entry.id === block.id ? [{ ...entry, text: text.trimEnd() }, added] : [entry])), { id: added.id, caret: added.text.length }, before);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, block: Block, index: number) {
    if (event.nativeEvent.isComposing || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return;
    const { selectionStart: start, selectionEnd: end } = event.currentTarget;
    const previous = blocks[index - 1];
    const following = blocks[index + 1];

    if (event.key === "Enter" && block.kind !== "code") {
      const list = lists.includes(block.kind);
      if (list && !block.text) change(blocks.map((entry) => (entry.id === block.id ? { id: block.id, kind: "text", text: "" } : entry)), { id: block.id, caret: 0 });
      else {
        const added: Block = { id: crypto.randomUUID(), kind: list ? block.kind : "text", text: block.text.slice(end) };
        change(blocks.flatMap((entry) => (entry.id === block.id ? [{ ...entry, text: block.text.slice(0, start) }, added] : [entry])), { id: added.id, caret: 0 });
      }
    } else if (event.key === "Backspace" && start === 0 && end === 0 && block.kind !== "text") {
      change(blocks.map((entry) => (entry.id === block.id ? { id: block.id, kind: "text", text: block.text } : entry)), { id: block.id, caret: 0 });
    } else if (event.key === "Backspace" && start === 0 && end === 0 && previous) {
      change(blocks.filter((entry) => entry.id !== block.id).map((entry) => (entry.id === previous.id ? { ...entry, text: entry.text + block.text } : entry)), { id: previous.id, caret: previous.text.length });
    } else if (event.key === "ArrowUp" && end === 0 && previous) {
      fields.current.get(previous.id)?.focus();
    } else if (event.key === "ArrowDown" && start === block.text.length && following) {
      fields.current.get(following.id)?.focus();
    } else return;
    event.preventDefault();
  }

  function addBlock() {
    let id = blocks.at(-1)?.id;
    const last = blocks.at(-1);
    if (!id || last?.kind !== "text" || last.text) {
      id = crypto.randomUUID();
      const added: Block = { id, kind: "text", text: "" };
      flushSync(() => change([...blocks, added], { id: added.id, caret: 0 }));
    }
    fields.current.get(id)?.focus();
    // Types the slash for people who came by mouse or touch, so they learn the key.
    document.execCommand("insertText", false, "/");
  }

  function loadRecipes() {
    clearTimeout(loading.current);
    setLoaded("loading");
    loading.current = setTimeout(() => setLoaded(offline ? "error" : "ready"), 900);
  }

  let step = 0;

  return (
    <section
      aria-label="Saturday opening plan"
      onKeyDown={(event) => {
        if (event.key.toLowerCase() !== "z" || !(event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        if (event.shiftKey) travel(future.current, past.current);
        else travel(past.current, future.current);
      }}
      className="w-full min-w-0 rounded-xl border border-border bg-card text-[13px]"
    >
      <header className="px-4 pt-5 pb-2 sm:px-6">
        <h2 className="text-xl font-semibold tracking-tight">Saturday opening plan</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Rowan Street Bakery</p>
      </header>

      <div className="px-2 pb-3 sm:px-4">
        {blocks.map((block, index) => {
          step = block.kind === "number" ? step + 1 : 0;
          return (
            <div key={block.id} className="border-l-2 border-transparent pr-2 pl-1.5 transition-colors focus-within:border-ring">
              <div className={cn("flex items-start", boxes[block.kind])}>
                <Marker block={block} step={step} onDone={(done) => change(blocks.map((entry) => (entry.id === block.id ? { ...entry, done } : entry)), null)} />
                <SlashMenu
                  ref={(field) => {
                    if (field) fields.current.set(block.id, field);
                    else fields.current.delete(block.id);
                  }}
                  aria-label={names[block.kind]}
                  placeholder={block.kind === "text" ? "Type / to add a block" : names[block.kind]}
                  items={loaded === "ready" ? [...local, ...recipes] : local}
                  value={block.text}
                  onValueChange={(text) => edit(block, text)}
                  onInsert={(item, detail) => insert(block, item, detail)}
                  onKeyDown={(event) => onKeyDown(event, block, index)}
                  menuDisabled={block.kind === "code"}
                  remote={{ label: "Recipes", status: loaded === "idle" ? "loading" : loaded, onRetry: loadRecipes }}
                  onQueryChange={(query) => query !== null && loaded === "idle" && loadRecipes()}
                  spellCheck={false}
                  className={cn("flex-1 py-2 leading-6 outline-none sm:leading-6", looks[block.kind], block.done && "text-muted-foreground line-through")}
                />
              </div>
            </div>
          );
        })}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-x-4 border-t border-border px-2 py-1 sm:px-4">
        <button type="button" aria-haspopup="listbox" onClick={addBlock} className="flex h-10 items-center gap-2 rounded-lg px-2 font-medium transition-colors hover:bg-accent">
          <PlusIcon aria-hidden className="size-4" /> Add a block
        </button>
        <label className="flex h-10 items-center gap-2 px-2 text-muted-foreground">
          <input
            type="checkbox"
            checked={offline}
            onChange={(event) => {
              clearTimeout(loading.current);
              setOffline(event.target.checked);
              setLoaded("idle");
            }}
            className="size-4 accent-brand"
          />
          Work offline
        </label>
      </footer>
    </section>
  );
}
