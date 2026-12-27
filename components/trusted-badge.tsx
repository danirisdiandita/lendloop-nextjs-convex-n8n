import { BadgeCheck } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function TrustedBadge() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" aria-label="Trusted lender" className="inline-flex text-primary">
          <BadgeCheck className="size-3.5" strokeWidth={1.75} />
        </span>
      </TooltipTrigger>
      <TooltipContent>Trusted lender</TooltipContent>
    </Tooltip>
  );
}

export function PersonName({ name, trusted }: { name: string; trusted: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className="truncate">{name}</span>
      {trusted && <TrustedBadge />}
    </span>
  );
}
