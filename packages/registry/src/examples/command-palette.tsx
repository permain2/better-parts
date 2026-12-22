"use client";

import { useState } from "react";
import { BankIcon, FileTextIcon, GearSixIcon, MagnifyingGlassIcon, MoonIcon, PaperPlaneTiltIcon, SignOutIcon, UserPlusIcon } from "@phosphor-icons/react";
import { CommandPalette, type Command } from "@/components/command-palette";

export default function Example() {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState<string | null>(null);

  const commands: Command[] = [
    { id: "invoice", label: "Create invoice", group: "Actions", icon: FileTextIcon, shortcut: ["C", "I"], keywords: "new bill" },
    { id: "send", label: "Send payment", group: "Actions", icon: PaperPlaneTiltIcon, shortcut: ["C", "P"], keywords: "transfer pay wire" },
    { id: "invite", label: "Invite a teammate", group: "Actions", icon: UserPlusIcon, keywords: "add user member" },
    { id: "accounts", label: "Go to accounts", group: "Navigate", icon: BankIcon, shortcut: ["G", "A"] },
    { id: "settings", label: "Go to settings", group: "Navigate", icon: GearSixIcon, shortcut: ["G", "S"], keywords: "preferences" },
    { id: "theme", label: "Switch to dark mode", group: "Preferences", icon: MoonIcon, keywords: "theme appearance night" },
    { id: "signout", label: "Sign out", group: "Preferences", icon: SignOutIcon, keywords: "logout leave" },
  ].map((command) => ({ ...command, onSelect: () => setLast(command.label) }));

  return (
    <div className="grid justify-items-center gap-3 text-[13px]">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-72 max-w-full items-center gap-2.5 rounded-lg border border-input bg-card pr-2 pl-3 text-muted-foreground transition-colors hover:bg-accent"
      >
        <MagnifyingGlassIcon aria-hidden className="size-4" />
        <span className="flex-1 text-left">Search or run a command</span>
        <kbd className="rounded-md border border-border px-1.5 py-0.5 font-sans text-[11px]">⌘K</kbd>
      </button>
      <p aria-live="polite" className="h-5 text-muted-foreground">
        {last && `Ran: ${last}`}
      </p>
      <CommandPalette commands={commands} open={open} onOpenChange={setOpen} />
    </div>
  );
}
