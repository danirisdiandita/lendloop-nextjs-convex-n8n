import { ArrowUpRight, Inbox, ListChecks, Package, Users, Wrench, type LucideIcon } from "lucide-react";

export type NavItem = { title: string; href: string; icon: LucideIcon };

export const MAIN_NAV: NavItem[] = [
  { title: "All tools", href: "/tools", icon: Wrench },
  { title: "My listings", href: "/listings", icon: Package },
  { title: "My requests", href: "/requests", icon: ArrowUpRight },
  { title: "Incoming requests", href: "/incoming", icon: Inbox },
];

export const ADMIN_NAV: NavItem[] = [
  { title: "All loans", href: "/admin/loans", icon: ListChecks },
  { title: "Users", href: "/admin/users", icon: Users },
];
