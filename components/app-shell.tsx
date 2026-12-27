"use client";

import { createContext, use, useMemo, useState, type ReactNode } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { AppSidebar } from "./app-sidebar";
import { CommandMenu } from "./command-menu";
import { ToolFormDialog } from "./tool-form-dialog";

type ShellActions = { openNewListing: () => void; openCommandMenu: () => void };

const ShellContext = createContext<ShellActions | null>(null);

export function useShell(): ShellActions {
  const actions = use(ShellContext);
  if (actions === null) throw new Error("useShell must be used inside <AppShell>.");
  return actions;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [commandOpen, setCommandOpen] = useState(false);
  const [newListingOpen, setNewListingOpen] = useState(false);
  const actions = useMemo<ShellActions>(
    () => ({ openNewListing: () => setNewListingOpen(true), openCommandMenu: () => setCommandOpen(true) }),
    [],
  );

  useHotkeys({
    "mod+k": (event) => {
      event.preventDefault();
      setCommandOpen((open) => !open);
    },
    n: () => setNewListingOpen(true),
  });

  return (
    <ShellContext value={actions}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">{children}</SidebarInset>
      </SidebarProvider>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <ToolFormDialog open={newListingOpen} onOpenChange={setNewListingOpen} />
    </ShellContext>
  );
}
