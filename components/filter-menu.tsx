"use client";

import { ListFilter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";

const ALL = "all";

// Single choice, because each backend list query takes one optional filter value.
export function FilterMenu<T extends string>({
  label,
  allLabel,
  values,
  labels,
  value,
  onChange,
  open,
  onOpenChange,
  shortcut,
}: {
  label: string;
  allLabel: string;
  values: readonly T[];
  labels: Record<T, string>;
  value: T | undefined;
  onChange: (value: T | undefined) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  shortcut?: string;
}) {
  return (
    <div className="flex items-center gap-1">
      {value && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => onChange(undefined)}
          aria-label={`Clear filter ${labels[value]}`}
        >
          {labels[value]}
          <X className="size-3" strokeWidth={1.75} />
        </Button>
      )}
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-muted-foreground">
            <ListFilter className="size-4" strokeWidth={1.75} />
            Filter
            {shortcut && <Kbd className="font-mono text-[11px]">{shortcut}</Kbd>}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel className="text-xs text-muted-foreground">{label}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup
            value={value ?? ALL}
            onValueChange={(next) => onChange(next === ALL ? undefined : (next as T))}
          >
            <DropdownMenuRadioItem value={ALL}>{allLabel}</DropdownMenuRadioItem>
            {values.map((option) => (
              <DropdownMenuRadioItem key={option} value={option}>
                {labels[option]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
