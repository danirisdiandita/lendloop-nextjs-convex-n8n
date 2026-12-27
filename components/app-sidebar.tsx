"use client";

import { UserButton } from "@clerk/nextjs";
import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Kbd } from "@/components/ui/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useIncomingRequests } from "@/hooks/use-loans";
import { useShell } from "./app-shell";
import { ADMIN_NAV, MAIN_NAV, type NavItem } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";
import { TrustedBadge } from "./trusted-badge";

function NavLinks({ items, badges = {} }: { items: NavItem[]; badges?: Record<string, number> }) {
  const pathname = usePathname();
  return (
    <SidebarMenu>
      {items.map((item) => (
        <SidebarMenuItem key={item.href}>
          <SidebarMenuButton asChild size="sm" isActive={pathname.startsWith(item.href)} tooltip={item.title}>
            <Link href={item.href}>
              <item.icon strokeWidth={1.75} />
              <span>{item.title}</span>
            </Link>
          </SidebarMenuButton>
          {(badges[item.href] ?? 0) > 0 && (
            <SidebarMenuBadge aria-label={`${badges[item.href]} waiting`}>{badges[item.href]}</SidebarMenuBadge>
          )}
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}

export function AppSidebar() {
  const { openCommandMenu } = useShell();
  const me = useCurrentUser().data;
  const incoming = useIncomingRequests().data ?? [];
  const waiting = incoming.filter((loan) => loan.status === "pending" && loan.nextStatuses.length > 0).length;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-1">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="font-semibold tracking-[-0.01em]">
              <Link href="/tools">
                <span className="flex size-4 items-center justify-center rounded-sm bg-primary text-[10px] text-primary-foreground">
                  L
                </span>
                <span>LendLoop</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton size="sm" onClick={openCommandMenu} tooltip="Search" className="text-muted-foreground">
              <Search strokeWidth={1.75} />
              <span>Search</span>
              <Kbd className="ml-auto font-mono text-[11px]">⌘K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label="Main">
              <NavLinks items={MAIN_NAV} badges={{ "/incoming": waiting }} />
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
        {me?.role === "admin" && (
          <SidebarGroup>
            <SidebarGroupLabel>Admin</SidebarGroupLabel>
            <SidebarGroupContent>
              <nav aria-label="Admin">
                <NavLinks items={ADMIN_NAV} />
              </nav>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-2 px-1 group-data-[collapsible=icon]:flex-col">
          <UserButton />
          {me && (
            <span className="flex min-w-0 flex-1 items-center gap-1 truncate group-data-[collapsible=icon]:hidden">
              <span className="truncate">{me.name}</span>
              {me.trustedLender && <TrustedBadge />}
            </span>
          )}
          <ThemeToggle />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
