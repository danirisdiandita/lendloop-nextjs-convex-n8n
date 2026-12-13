"use client";

import { Moon, Plus, Sun, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { CATEGORY_LABELS } from "@/convex/model";
import { useIsAdmin } from "@/hooks/use-current-user";
import { useTools } from "@/hooks/use-tools";
import { useShell } from "./app-shell";
import { ADMIN_NAV, MAIN_NAV } from "./nav-items";
import { useToggleTheme } from "./theme-toggle";

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const { openNewListing } = useShell();
  const theme = useToggleTheme();
  const tools = useTools().data ?? [];

  function run(action: () => void) {
    onOpenChange(false);
    action();
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Command menu" description="Go to a page, run an action or find a tool.">
      <CommandInput placeholder="Type a command or search tools" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Actions">
          <CommandItem onSelect={() => run(openNewListing)}>
            <Plus strokeWidth={1.75} />
            New listing
            <CommandShortcut className="font-mono">N</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(theme.toggle)}>
            {theme.next === "light" ? <Sun strokeWidth={1.75} /> : <Moon strokeWidth={1.75} />}
            Switch to {theme.next} theme
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="Go to">
          {[...MAIN_NAV, ...(isAdmin ? ADMIN_NAV : [])].map((item) => (
            <CommandItem key={item.href} onSelect={() => run(() => router.push(item.href))}>
              <item.icon strokeWidth={1.75} />
              {item.title}
            </CommandItem>
          ))}
        </CommandGroup>
        {tools.length > 0 && (
          <CommandGroup heading="Tools">
            {tools.map((tool) => (
              <CommandItem
                key={tool._id}
                value={`${tool.name} ${tool._id}`}
                keywords={[CATEGORY_LABELS[tool.category]]}
                onSelect={() => run(() => router.push(`/tools?tool=${tool._id}`))}
              >
                <Wrench strokeWidth={1.75} />
                {tool.name}
                <span className="ml-auto text-xs text-muted-foreground">{CATEGORY_LABELS[tool.category]}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
