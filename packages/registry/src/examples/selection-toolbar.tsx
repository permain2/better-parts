"use client";

import { useRef, useState } from "react";
import { SelectionToolbar, selectText, type TextRun } from "@/components/selection-toolbar";

const phrase = "Thursday 14 January at 18:00";

const firstHeading: TextRun[] = [{ text: "Glaze night has a " }, { text: "new", marks: ["italic"] }, { text: " date" }];

const firstMessage: TextRun[] = [
  { text: "Glaze night moves to " },
  { text: "Thursday 14 January", marks: ["bold"] },
  { text: " at 18:00 while the big kiln gets a new element. Bring up to three fired pieces and an apron you do not mind losing.\n\nShelf space is " },
  { text: "first come, first served", marks: ["italic"] },
  { text: ". Read the firing guide before you load anything taller than 20\u00a0cm. The side door code is " },
  { text: "4471#", marks: ["code"] },
  { text: ", and you can still " },
  { text: "book a wheel", href: "https://pennywick.example/wheels" },
  { text: " for the weekend." },
];

const pages = ["/", "/wheels", "/firing", "/glaze-night"];

/** Stands in for a server that knows which pages the studio has. */
async function checkLink(href: string) {
  await new Promise((resolve) => setTimeout(resolve, 700));
  const url = new URL(href);
  if (url.hostname === "pennywick.example" && !pages.includes(url.pathname)) throw new Error(`There is no page at ${url.pathname}. Try /firing or /wheels.`);
}

const buttonClass = "h-10 rounded-lg border border-input bg-card px-3 font-medium transition-colors enabled:hover:bg-accent disabled:text-muted-foreground disabled:opacity-60 aria-pressed:bg-accent sm:h-8";

export default function Example() {
  const [heading, setHeading] = useState(firstHeading);
  const [message, setMessage] = useState(firstMessage);
  const [preview, setPreview] = useState(false);
  const [open, setOpen] = useState(false);
  const messageRef = useRef<HTMLDivElement>(null);

  function selectPhrase() {
    const root = messageRef.current?.querySelector<HTMLElement>("[role=textbox]");
    if (!root) return;
    const text = message.map((run) => run.text).join("");
    const start = Math.max(0, text.indexOf(phrase));
    selectText(root, start, Math.min(text.length, start + phrase.length));
  }

  return (
    <section aria-label="Email to members" className="grid w-full min-w-0 gap-4 text-[13px]">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div>
          <h2 className="text-sm font-medium">Email to members</h2>
          <p className="text-xs text-muted-foreground tabular-nums">Pennywick Kiln, 84 people</p>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-expanded={open} disabled={preview} onClick={selectPhrase} className={buttonClass}>
            Select a phrase
          </button>
          <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)} className={buttonClass}>
            Read only
          </button>
        </div>
      </header>

      <div className="grid gap-1.5">
        <p className="font-medium">Heading</p>
        <SelectionToolbar label="Heading" value={heading} onValueChange={setHeading} actions={["italic"]} readOnly={preview} className="font-medium" />
      </div>

      <div ref={messageRef} className="grid gap-1.5">
        <p className="font-medium">Message</p>
        <SelectionToolbar label="Message" value={message} onValueChange={setMessage} onCheckLink={checkLink} onOpenChange={setOpen} readOnly={preview} />
      </div>
    </section>
  );
}
