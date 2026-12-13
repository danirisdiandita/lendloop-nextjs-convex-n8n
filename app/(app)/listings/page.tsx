"use client";

import { MoreHorizontal, Package, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/list-states";
import { NewListingButton } from "@/components/new-listing-button";
import { PageHeader } from "@/components/page-header";
import { QueryView } from "@/components/query-view";
import { ToolFormDialog } from "@/components/tool-form-dialog";
import { ToolRow } from "@/components/tool-row";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDeleteTool, useMyListings, type ToolRow as ToolRowData } from "@/hooks/use-tools";

export default function MyListingsPage() {
  const listings = useMyListings();
  const deleteTool = useDeleteTool();
  const [editing, setEditing] = useState<ToolRowData | null>(null);
  const [deleting, setDeleting] = useState<ToolRowData | null>(null);

  function confirmDelete(tool: ToolRowData) {
    deleteTool.mutate({ toolId: tool._id }, { onSuccess: () => toast.success("Listing deleted") });
  }

  return (
    <>
      <PageHeader title="My listings">
        <NewListingButton />
      </PageHeader>
      <QueryView
        query={listings}
        empty={<EmptyState icon={Package} title="You aren't lending anything yet." action={<NewListingButton />} />}
      >
        {(tools) => (
          <ul className="divide-y divide-border border-b">
            {tools.map((tool) => (
              <li key={tool._id} className="flex items-center pr-3">
                <div className="min-w-0 flex-1">
                  <ToolRow tool={tool} showOwner={false} onOpen={() => setEditing(tool)} />
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-7" aria-label={`Actions for ${tool.name}`}>
                      <MoreHorizontal className="size-4" strokeWidth={1.75} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(tool)}>
                      <Pencil strokeWidth={1.75} />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(tool)}>
                      <Trash2 strokeWidth={1.75} />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </QueryView>

      <ToolFormDialog
        tool={editing ?? undefined}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          copy={{
            title: `Delete ${deleting.name}?`,
            description:
              "Pending requests for it are declined and the borrowers are told. A tool on loan can't be deleted until it's returned.",
            action: "Delete listing",
          }}
          onConfirm={() => confirmDelete(deleting)}
        />
      )}
    </>
  );
}
