import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/convex/model";
import type { ToolRow as ToolRowData } from "@/hooks/use-tools";
import { cn } from "@/lib/utils";
import { AvailabilityBadge } from "./status-badge";
import { PersonName } from "./trusted-badge";

export function ToolRow({
  tool,
  selected = false,
  showOwner = true,
  onOpen,
}: {
  tool: ToolRowData;
  selected?: boolean;
  showOwner?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-selected={selected || undefined}
      className={cn(
        "flex h-10 w-full items-center gap-3 px-6 text-left transition-colors duration-150 outline-none",
        "hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-[selected]:bg-accent",
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate font-medium">{tool.name}</span>
        {tool.isMine && showOwner && (
          <Badge variant="outline" className="h-4 rounded-sm px-1 text-[11px] text-muted-foreground">
            Yours
          </Badge>
        )}
      </span>
      <span className="hidden w-28 shrink-0 truncate text-muted-foreground sm:block">{CATEGORY_LABELS[tool.category]}</span>
      <span className="hidden w-12 shrink-0 text-muted-foreground md:block">{CONDITION_LABELS[tool.condition]}</span>
      {showOwner && (
        <span className="hidden w-40 shrink-0 text-muted-foreground lg:flex">
          <PersonName name={tool.owner.name} trusted={tool.owner.trustedLender} />
        </span>
      )}
      <span className="flex w-24 shrink-0 justify-end">
        <AvailabilityBadge availability={tool.availability} />
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
    </button>
  );
}
