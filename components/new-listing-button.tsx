"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useShell } from "./app-shell";

export function NewListingButton() {
  const { openNewListing } = useShell();
  return (
    <Button size="sm" className="h-7 gap-1.5 px-2" onClick={openNewListing}>
      <Plus className="size-4" strokeWidth={1.75} />
      New listing
      <Kbd className="hidden bg-primary-foreground/15 font-mono text-[11px] text-primary-foreground sm:inline-flex">N</Kbd>
    </Button>
  );
}
