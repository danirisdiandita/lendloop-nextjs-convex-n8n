"use client";

import { Search, Wrench } from "lucide-react";
import { useRef, useState } from "react";
import { FilterMenu } from "@/components/filter-menu";
import { EmptyState } from "@/components/list-states";
import { NewListingButton } from "@/components/new-listing-button";
import { PageHeader } from "@/components/page-header";
import { QueryView } from "@/components/query-view";
import { ToolRow } from "@/components/tool-row";
import { ToolSheet } from "@/components/tool-sheet";
import { parseLiteral, useSearchParam } from "@/hooks/use-search-param";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CATEGORIES, CATEGORY_LABELS } from "@/convex/model";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { useTools } from "@/hooks/use-tools";

export function ToolsView() {
  const [categoryParam, setCategory] = useSearchParam("category");
  const [openToolId, setOpenToolId] = useSearchParam("tool");
  const category = parseLiteral(CATEGORIES, categoryParam);
  const tools = useTools(category);

  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const needle = search.trim().toLowerCase();
  const visible = tools.data?.filter((tool) => tool.name.toLowerCase().includes(needle));
  const count = visible?.length ?? 0;
  const cursor = selected === null ? null : Math.min(selected, count - 1);
  const openTool = tools.data?.find((tool) => tool._id === openToolId);

  useHotkeys({
    "/": () => searchRef.current?.focus(),
    f: () => setFilterOpen(true),
    j: () => setSelected(cursor === null ? 0 : Math.min(cursor + 1, count - 1)),
    k: () => setSelected(cursor === null ? 0 : Math.max(cursor - 1, 0)),
    enter: () => {
      const tool = cursor === null ? undefined : visible?.[cursor];
      if (tool) setOpenToolId(tool._id);
    },
  });

  const filtered = category !== undefined || needle !== "";

  return (
    <>
      <PageHeader title="All tools">
        <div className="relative hidden sm:block">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
            placeholder="Search tools  /"
            aria-label="Search tools"
            className="h-7 w-48 pl-7 text-[13px]"
          />
        </div>
        <FilterMenu
          label="Category"
          allLabel="All categories"
          values={CATEGORIES}
          labels={CATEGORY_LABELS}
          value={category}
          onChange={(next) => setCategory(next ?? null)}
          open={filterOpen}
          onOpenChange={setFilterOpen}
          shortcut="F"
        />
        <NewListingButton />
      </PageHeader>

      <QueryView
        query={{ ...tools, data: visible }}
        empty={
          filtered ? (
            <EmptyState
              icon={Search}
              title="No tools match these filters."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setCategory(null);
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState icon={Wrench} title="No tools listed yet. Be the first to lend one." action={<NewListingButton />} />
          )
        }
      >
        {(rows) => (
          <div role="list" className="divide-y divide-border border-b">
            {rows.map((tool, index) => (
              <div role="listitem" key={tool._id}>
                <ToolRow
                  tool={tool}
                  selected={index === cursor && openTool === undefined}
                  onOpen={() => {
                    setSelected(index);
                    setOpenToolId(tool._id);
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </QueryView>

      <ToolSheet tool={openTool} onClose={() => setOpenToolId(null)} />
    </>
  );
}
