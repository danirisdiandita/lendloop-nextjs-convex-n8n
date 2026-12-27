"use client";

import { Users } from "lucide-react";
import { toast } from "sonner";
import { AdminOnly } from "@/components/admin-only";
import { EmptyState } from "@/components/list-states";
import { PageHeader } from "@/components/page-header";
import { QueryView } from "@/components/query-view";
import { TrustedBadge } from "@/components/trusted-badge";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useSetTrustedLender, useUsers, type AdminUser } from "@/hooks/use-admin";

function UserRow({ user }: { user: AdminUser }) {
  const setTrusted = useSetTrustedLender();
  const switchId = `trusted-${user._id}`;

  function toggle(trusted: boolean) {
    setTrusted.mutate(
      { userId: user._id, trusted },
      { onSuccess: () => toast.success(trusted ? `${user.name} is now a trusted lender` : "Trusted lender badge removed") },
    );
  }

  return (
    <li className="flex h-10 items-center gap-3 px-6">
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="truncate font-medium">{user.name}</span>
        {user.trustedLender && <TrustedBadge />}
        {user.role === "admin" && (
          <Badge variant="outline" className="h-4 rounded-sm px-1 text-[11px] text-muted-foreground">
            Admin
          </Badge>
        )}
      </span>
      <Label htmlFor={switchId} className="text-xs font-normal text-muted-foreground">
        Trusted lender
      </Label>
      <Switch
        id={switchId}
        checked={user.trustedLender}
        disabled={setTrusted.isPending}
        onCheckedChange={toggle}
      />
    </li>
  );
}

export default function UsersPage() {
  const users = useUsers();
  return (
    <>
      <PageHeader title="Users" />
      <AdminOnly>
        <QueryView query={users} empty={<EmptyState icon={Users} title="No one has signed in yet." />}>
          {(rows) => (
            <ul className="divide-y divide-border border-b">
              {rows.map((user) => (
                <UserRow key={user._id} user={user} />
              ))}
            </ul>
          )}
        </QueryView>
      </AdminOnly>
    </>
  );
}
