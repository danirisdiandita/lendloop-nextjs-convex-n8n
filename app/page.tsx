import { Show, SignInButton } from "@clerk/nextjs";
import { fetchQuery } from "convex/nextjs";
import { ArrowRight, Wrench } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { EmptyState, ErrorState } from "@/components/list-states";
import { StatusDot } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { CATEGORY_LABELS } from "@/convex/model";
import type { PublicTool } from "@/hooks/use-tools";

async function loadPublicTools(): Promise<PublicTool[] | null> {
  try {
    // In Docker the browser's Convex URL doesn't reach the backend, so the server uses the in-network one.
    return await fetchQuery(
      api.tools.listPublic,
      {},
      { url: process.env.CONVEX_SERVER_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL },
    );
  } catch {
    return null;
  }
}

function PublicToolList({ tools }: { tools: PublicTool[] | null }) {
  if (tools === null) return <ErrorState message="The tool list couldn't load. Refresh to try again." />;
  if (tools.length === 0) return <EmptyState icon={Wrench} title="Every tool is out on loan right now. Check back soon." />;
  return (
    <ul className="divide-y divide-border">
      {tools.map((tool) => (
        <li key={tool._id} className="flex h-10 items-center gap-3 px-3">
          <StatusDot tone="green" />
          <span className="flex-1 truncate font-medium">{tool.name}</span>
          <span className="text-muted-foreground">{CATEGORY_LABELS[tool.category]}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function Home() {
  // Availability changes with every loan, so render per request instead of at build time.
  await connection();
  const tools = await loadPublicTools();

  return (
    <main className="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-16 px-6 py-24">
      <section className="flex flex-col items-start gap-4">
        <p className="flex items-center gap-2 text-sm font-semibold tracking-[-0.01em]">
          <span className="flex size-5 items-center justify-center rounded-sm bg-primary text-[11px] text-primary-foreground">
            L
          </span>
          LendLoop
        </p>
        <h1 className="max-w-2xl text-5xl leading-[1.05] font-semibold tracking-[-0.02em]">
          Borrow what you need. Lend what you don&apos;t.
        </h1>
        <p className="max-w-xl text-base text-muted-foreground">
          A lending board for your neighborhood. List the tools sitting in your shed, ask to borrow the ones you need,
          and get a reminder when something is due back.
        </p>
        <div className="mt-2">
          <Show when="signed-out">
            <SignInButton mode="modal" forceRedirectUrl="/tools">
              <Button>Sign in to lend or borrow</Button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <Button asChild>
              <Link href="/tools">
                Open LendLoop
                <ArrowRight className="size-4" strokeWidth={1.75} />
              </Link>
            </Button>
          </Show>
        </div>
      </section>

      <section aria-labelledby="available-heading" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between px-3">
          <h2 id="available-heading" className="text-sm font-semibold">
            Available now
          </h2>
          {tools && tools.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {tools.length} {tools.length === 1 ? "tool" : "tools"}
            </span>
          )}
        </div>
        <div className="rounded-lg border">
          <PublicToolList tools={tools} />
        </div>
      </section>
    </main>
  );
}
