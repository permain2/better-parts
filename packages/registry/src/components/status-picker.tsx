"use client";

import { useEffect, useState, type ComponentType, type KeyboardEvent } from "react";
import {
  CellSignalFullIcon,
  CellSignalLowIcon,
  CellSignalMediumIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleDashedIcon,
  CircleHalfIcon,
  CircleIcon,
  DotsThreeIcon,
  SealWarningIcon,
  XCircleIcon,
  type IconProps,
} from "@phosphor-icons/react";
import { popoverClass, useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { cn } from "@/lib/utils";

export type PickerOption<Value extends string = string> = {
  value: Value;
  label: string;
  icon: ComponentType<IconProps>;
  /** Icon colour. Reserve colour for states that need attention. */
  tone?: string;
  weight?: IconProps["weight"];
};

export const statusOptions = [
  { value: "backlog", label: "Backlog", icon: CircleDashedIcon, tone: "text-muted-foreground" },
  { value: "todo", label: "Todo", icon: CircleIcon, tone: "text-muted-foreground" },
  { value: "doing", label: "In progress", icon: CircleHalfIcon, tone: "text-warning", weight: "fill" },
  { value: "done", label: "Done", icon: CheckCircleIcon, tone: "text-success", weight: "fill" },
  { value: "canceled", label: "Canceled", icon: XCircleIcon, tone: "text-muted-foreground", weight: "fill" },
] as const satisfies readonly PickerOption[];

export const priorityOptions = [
  { value: "none", label: "No priority", icon: DotsThreeIcon, tone: "text-muted-foreground" },
  { value: "urgent", label: "Urgent", icon: SealWarningIcon, tone: "text-destructive", weight: "fill" },
  { value: "high", label: "High", icon: CellSignalFullIcon, weight: "fill" },
  { value: "medium", label: "Medium", icon: CellSignalMediumIcon, weight: "fill" },
  { value: "low", label: "Low", icon: CellSignalLowIcon, weight: "fill" },
] as const satisfies readonly PickerOption[];

export type StatusValue = (typeof statusOptions)[number]["value"];
export type PriorityValue = (typeof priorityOptions)[number]["value"];

export type StatusPickerProps<Value extends string> = {
  options: readonly PickerOption<Value>[];
  value: Value;
  onValueChange: (value: Value) => void;
  /** Names the field for assistive tech, for example "Status". */
  label: string;
  /** `pill` shows icon and text, `icon` shows only the icon for dense rows. */
  variant?: "pill" | "icon";
  align?: "start" | "end";
  className?: string;
};

export function StatusPicker<Value extends string>({
  options,
  value,
  onValueChange,
  label,
  variant = "pill",
  align = "start",
  className,
}: StatusPickerProps<Value>) {
  const pop = useAnchoredPopover({ align });
  const current = options.find((option) => option.value === value) ?? options[0]!;
  const [cursor, setCursor] = useState(0);
  const Icon = current.icon;

  useEffect(() => {
    if (!pop.open) return;
    setCursor(Math.max(0, options.findIndex((option) => option.value === value)));
    requestAnimationFrame(() => pop.panelRef.current?.focus());
  }, [pop.open, pop.panelRef, options, value]);

  function pick(option: PickerOption<Value> | undefined) {
    if (!option) return;
    onValueChange(option.value);
    pop.close();
    pop.triggerRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const digit = Number(event.key);
    if (digit >= 1 && digit <= options.length) {
      event.preventDefault();
      return pick(options[digit - 1]);
    }
    if (event.key === "ArrowDown") setCursor((cursor + 1) % options.length);
    else if (event.key === "ArrowUp") setCursor((cursor - 1 + options.length) % options.length);
    else if (event.key === "Enter" || event.key === " ") pick(options[cursor]);
    else if (/^[a-z]$/i.test(event.key)) {
      const next = options.findIndex((option, index) => index !== cursor && option.label.toLowerCase().startsWith(event.key.toLowerCase()));
      if (next !== -1) setCursor(next);
    } else return;
    event.preventDefault();
  }

  return (
    <>
      <button
        {...pop.triggerProps}
        data-slot="status-picker"
        aria-haspopup="listbox"
        aria-label={`${label}: ${current.label}`}
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium transition-colors hover:bg-accent",
          variant === "pill" ? "h-7 rounded-full border border-border bg-card pr-2.5 pl-2" : "size-7 justify-center rounded-md",
          pop.open && "bg-accent",
          className,
        )}
      >
        <Icon aria-hidden weight={current.weight ?? "bold"} className={cn("size-4", current.tone)} />
        {variant === "pill" && current.label}
      </button>

      <div {...pop.panelProps} role="listbox" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown} className={cn(popoverClass, "w-52 p-1 outline-none")}>
        {options.map((option, index) => {
          const OptionIcon = option.icon;
          return (
            <div
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              onPointerMove={() => index !== cursor && setCursor(index)}
              onClick={(event) => {
                event.stopPropagation();
                pick(option);
              }}
              className={cn("flex h-9 cursor-default items-center gap-2.5 rounded-md px-2 select-none sm:h-8", index === cursor && "bg-accent")}
            >
              <OptionIcon aria-hidden weight={option.weight ?? "bold"} className={cn("size-4", option.tone)} />
              <span className="flex-1">{option.label}</span>
              {option.value === value && <CheckIcon aria-hidden weight="bold" className="size-3.5" />}
              <kbd className="w-3 text-right font-sans text-[11px] text-muted-foreground">{index + 1}</kbd>
            </div>
          );
        })}
      </div>
    </>
  );
}
