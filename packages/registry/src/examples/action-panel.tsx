"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ActionPanel, type PanelAction, type PanelChoice, type PanelTarget } from "@/components/action-panel";
import { cn } from "@/lib/utils";

type Invoice = { id: string; customer: string; pence: number; status: "Draft" | "Sent" | "Overdue" | "Paid" | "Written off"; owner: string; due: string };

const start: Invoice[] = [
  { id: "INV-2051", customer: "Pennywort Bakery", pence: 124000, status: "Overdue", owner: "Mara Quill", due: "4 December" },
  { id: "INV-2052", customer: "Marrowfield Pottery", pence: 38650, status: "Overdue", owner: "Mara Quill", due: "9 December" },
  { id: "INV-2053", customer: "Ternhollow Studio", pence: 211500, status: "Sent", owner: "Idris Vane", due: "8 January" },
  { id: "INV-2054", customer: "Harrow and Pell Community Boathouse Trust, north slipway repairs", pence: 948000, status: "Paid", owner: "Idris Vane", due: "1 December" },
  { id: "INV-2049", customer: "Cobbleway Books", pence: 7400, status: "Written off", owner: "Mara Quill", due: "2 October" },
];
const team = ["Mara Quill", "Idris Vane", "Oona Birch"];
const tone: Partial<Record<Invoice["status"], string>> = { Overdue: "text-warning", Paid: "text-success" };

const pounds = (pence: number) => (pence / 100).toLocaleString("en-GB", { style: "currency", currency: "GBP" });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function actionsFor(invoice: Invoice | undefined): PanelAction[] {
  const open: PanelAction = { id: "open", label: "Show details", group: "Invoice", keywords: "open view due" };
  if (!invoice) return [];
  // Nothing else makes sense on a debt that was given up: one action, and the panel still opens.
  if (invoice.status === "Written off") return [open];
  const paid = invoice.status === "Paid" ? "Already paid" : undefined;
  return [
    open,
    { id: "pay", label: "Record payment", group: "Invoice", keywords: "paid settle", disabledReason: paid },
    { id: "remind", label: "Send reminder", group: "Invoice", shortcut: "mod+shift+e", keywords: "chase nudge email", disabledReason: paid },
    { id: "link", label: "Copy payment link", group: "Share and file", shortcut: "mod+shift+l", keywords: "url" },
    { id: "duplicate", label: "Duplicate as draft", group: "Share and file", shortcut: "mod+shift+u", keywords: "copy again" },
    {
      id: "assign",
      label: "Assign to",
      group: "Share and file",
      shortcut: "mod+shift+a",
      keywords: "owner colleague",
      submenu: async () => {
        await wait(700);
        return team.map((name) => ({ id: `assign:${name}`, label: name, disabledReason: name === invoice.owner ? "Has it now" : undefined }));
      },
    },
    {
      id: "delete",
      label: "Delete invoice",
      shortcut: "mod+shift+x",
      keywords: "remove void",
      destructive: { question: "Delete this invoice?", consequence: `${invoice.id} and its payment link stop working. This cannot be undone.`, confirm: "Delete for good", keep: "Keep invoice" },
    },
  ];
}

export default function Example() {
  const [invoices, setInvoices] = useState(start);
  const [selected, setSelected] = useState<string | null>("INV-2051");
  const [detail, setDetail] = useState<string | null>(null);
  const mailTried = useRef(false);
  const invoice = invoices.find((item) => item.id === selected);

  const patch = (id: string, change: Partial<Invoice>) => setInvoices((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)));

  async function run(action: PanelChoice, target: PanelTarget) {
    if (action.id.startsWith("assign:")) {
      patch(target.id, { owner: action.label });
      return `${target.id} assigned to ${action.label}`;
    }
    switch (action.id) {
      case "open":
        setDetail(target.id);
        return `Showing details for ${target.id}`;
      case "pay":
        await wait(400);
        patch(target.id, { status: "Paid" });
        return `Payment recorded for ${target.name}`;
      case "remind":
        await wait(450);
        // The first try for this customer fails, so the retry can be seen.
        if (target.id === "INV-2053" && !mailTried.current) {
          mailTried.current = true;
          throw new Error("The mail server did not answer.");
        }
        return `Reminder sent to ${target.name}`;
      case "link":
        await navigator.clipboard.writeText(`https://pay.larkfield.example/${target.id}`);
        return `Payment link for ${target.id} copied`;
      case "duplicate": {
        const id = `INV-${Math.max(2054, ...invoices.map((item) => Number(item.id.slice(4)))) + 1}`;
        setInvoices((list) => list.flatMap((item) => (item.id === target.id ? [item, { ...item, id, status: "Draft" as const }] : [item])));
        return `${id} created as a draft`;
      }
      case "delete": {
        const index = invoices.findIndex((item) => item.id === target.id);
        setInvoices((list) => list.filter((item) => item.id !== target.id));
        setSelected((invoices[index + 1] ?? invoices[index - 1])?.id ?? null);
        return `${target.id} deleted`;
      }
      default:
        throw new Error("This action is not set up.");
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const index = invoices.findIndex((item) => item.id === selected) + (event.key === "ArrowDown" ? 1 : -1);
    event.currentTarget.querySelectorAll<HTMLElement>("[data-row]")[Math.max(0, Math.min(index, invoices.length - 1))]?.focus();
  }

  return (
    <ActionPanel target={invoice ? { id: invoice.id, name: invoice.customer } : null} actions={actionsFor(invoice)} onRun={run} emptyReason="Select an invoice to see its actions.">
      <header className="flex h-12 items-center justify-between gap-3 border-b border-border pr-2 pl-4">
        <h2 className="truncate font-medium">Larkfield Joinery invoices</h2>
        <button
          type="button"
          disabled={!invoice}
          onClick={() => setSelected(null)}
          className="h-10 shrink-0 rounded-lg px-2 text-muted-foreground transition-colors enabled:hover:bg-accent enabled:hover:text-foreground disabled:opacity-50 sm:h-8"
        >
          Clear selection
        </button>
      </header>
      <div role="listbox" aria-label="Invoices" onKeyDown={onKeyDown} className="divide-y divide-border">
        {invoices.map((item, index) => (
          <div
            key={item.id}
            data-row={item.id}
            role="option"
            aria-selected={item.id === selected}
            tabIndex={item.id === selected || (!invoice && index === 0) ? 0 : -1}
            onFocus={() => setSelected(item.id)}
            onClick={() => setSelected(item.id)}
            className={cn("flex min-h-14 cursor-default items-center gap-4 px-4 py-2 focus-visible:-outline-offset-2", item.id === selected ? "bg-brand-soft" : "hover:bg-muted")}
          >
            <span className="min-w-0 flex-1">
              <span title={item.customer} className="block truncate font-medium">
                {item.customer}
              </span>
              <span className="block truncate text-xs text-muted-foreground tabular-nums">
                {item.id}, {item.owner}
                {detail === item.id && `, due ${item.due}`}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block tabular-nums">{pounds(item.pence)}</span>
              <span className={cn("block text-xs text-muted-foreground", tone[item.status])}>{item.status}</span>
            </span>
          </div>
        ))}
      </div>
      {invoices.length === 0 && <p className="px-4 py-8 text-center text-muted-foreground">No invoices left.</p>}
    </ActionPanel>
  );
}
