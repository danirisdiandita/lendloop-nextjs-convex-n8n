# AGENTS.md: LendLoop

LendLoop is a neighborhood tool-lending board. Neighbors list tools they're willing to lend, ask to borrow from each other, and get automatic notifications and reminders sent by n8n.

This repo is a **take-home assignment** for a Full-Stack Developer role. Reviewers grade it on:

1. Code structure and clarity
2. Security-minded thinking
3. UX and practicality
4. Integration design, reliability and error handling (n8n)
5. Documentation and reasoning

Every change should make at least one of these better. If a choice trades one of them away, say so in the README.

> UI and visual rules (shadcn/ui and Linear-style design) are in `DESIGNS.md`.
> Git workflow (a temporary worktree per task, merged locally into `local`, never pushed) is at the end of this file. Follow it for every task.

---

## Tech stack (fixed: do not substitute)

| Layer            | Technology                                   | Notes |
| ---------------- | -------------------------------------------- | ----- |
| Framework        | **Next.js (App Router)**                     | Server Components by default; `"use client"` only where interactivity needs it. No Pages Router. |
| Language         | **TypeScript** (`strict: true`)              | No `any`, and no `@ts-ignore` unless it has a justifying comment. |
| Auth             | **Clerk**                                    | `@clerk/nextjs`, `clerkMiddleware()`, `<ClerkProvider>`, Clerk JWT template named `convex`. |
| Data and backend | **Convex**                                   | Schema, queries, mutations, actions and HTTP actions. All business rules and access control live here. |
| Automation       | **n8n** (self-hosted with Docker, or n8n Cloud) | Webhook workflow and daily scheduled workflow, plus an error workflow. |
| UI               | **shadcn/ui** + Tailwind CSS                  | See `DESIGNS.md`. |
| Local infra      | **docker-compose**                           | One `docker-compose.yml` runs n8n and self-hosted Convex (backend and dashboard). No Convex cloud account. Next.js runs on the host. |

Fits the wider role (keep it in mind, but don't add it unless asked): AWS (Lambda, ECS, API Gateway, RDS/DynamoDB, S3, CloudFront, Cognito, Bedrock, CloudTrail), Datadog, Sentry. Mention it in the "Running in production" section of the README, not in the code.

---

## Suggested repo layout

```
app/
  (public)/page.tsx            # public landing: tagline + read-only tool list + Clerk sign-in
  (app)/layout.tsx             # signed-in shell (sidebar)
  (app)/tools/page.tsx         # all tools, availability, category filter
  (app)/listings/page.tsx      # my listings
  (app)/requests/page.tsx      # my requests (as borrower)
  (app)/incoming/page.tsx      # incoming requests (as lender)
  (app)/admin/loans/page.tsx   # admin: all loans
  providers.tsx                # ClerkProvider + ConvexProviderWithClerk + QueryClientProvider
hooks/                         # every data hook lives here (TanStack Query), one file per domain
  use-tools.ts                 # useAvailableTools(), useMyListings(), useCreateTool(), …
  use-loans.ts                 # useMyRequests(), useIncomingRequests(), useRequestLoan(), …
  use-admin.ts                 # useAllLoans(), useRemoveListing(), useSetTrustedLender()
components/
  ui/                          # shadcn/ui generated components
  ...                          # app compositions (tool-row, loan-status-badge, …)
convex/
  schema.ts
  model.ts                     # every literal union (categories, statuses, …) + UI labels
  auth.config.ts               # Clerk issuer for Convex
  convex.config.ts             # declares the Convex env vars (push fails if one is unset)
  lib/auth.ts                  # requireUser(), requireAdmin(), requireOwnedTool()
  lib/loanRules.ts             # TRANSITIONS table, date rules, availability (pure)
  lib/lending.ts               # transitionLoan(), withdrawTool() against the database
  lib/rows.ts                  # read models returned to the UI (tool and loan rows)
  lib/hmac.ts                  # sign/verify helpers (Web Crypto)
  tools.ts                     # queries/mutations for listings
  loans.ts                     # borrow requests, approve/decline, return
  admin.ts                     # admin-only functions
  notifications.ts             # internal action → n8n webhook, retries
  integration.ts               # internal functions behind the n8n HTTP endpoints
  http.ts                      # HTTP actions for n8n (overdue list, reminder write-back)
  seed.ts                      # demo data: npx convex run seed:run
  *.test.ts                    # convex-test suites (npm test)
docs/integration.md            # n8n contract: endpoints, signing, payloads, retries
proxy.ts                       # clerkMiddleware (Next 16 renamed middleware.ts to proxy.ts)
n8n/
  workflows/                   # exported workflow JSON (no secrets)
  docker-compose.yml           # or at repo root
README.md
DESIGNS.md
.env.example                   # every variable, no real values
```

---

## Domain model (Convex)

- **users**: `tokenIdentifier` (index `by_token`), `name`, `email` (index `by_email`), `role: "admin" | "user"`, `trustedLender: boolean`.
- **tools**: `ownerId`, `name`, `category` (`power_tools | hand_tools | garden | kitchen | camping | cleaning | other`), `condition` (`new | good | fair | worn`), `description`. No status field: availability (`available | requested | on_loan`) is derived from loans, so it can't drift.
- **loans** (borrow requests): `toolId`, `toolName` (snapshot, so history survives a deleted tool), `borrowerId`, `lenderId`, `startDate`, `endDate` (`YYYY-MM-DD`, UTC, inclusive), `status: "pending" | "approved" | "declined" | "cancelled" | "returned"`, `decidedAt?`, `returnedAt?`.
- **automationEvents** (reminder or notification log): `loanId`, `kind: "request_notification" | "overdue_reminder"`, `status: "sent" | "failed"`, `idempotencyKey` (index `by_key`, one row per key), `attempt?`, `detail?`, `updatedAt`. This drives the bonus "Reminder sent 2 days ago" line in the UI.

Every literal union lives in `convex/model.ts`. Import it instead of repeating the values. The loan lifecycle is the `TRANSITIONS` table in `convex/lib/loanRules.ts`, and that table is the only place to change it. Declare every field with `v.*` validators in `schema.ts`. Add indexes for every query pattern. Never call `.filter()` on large tables when an index would do.

---

## Roles and access control (enforced in Convex, not just the UI)

- **Identity comes from `ctx.auth.getUserIdentity()`, never from arguments.** Never accept `userId`, `role` or `ownerId` from the client.
- Every public query and mutation starts with a guard from `convex/lib/auth.ts`:
  - `requireUser(ctx)` returns the user record, or throws.
  - `requireAdmin(ctx)` throws unless `role === "admin"`.
  - Owner checks: a user may edit or delete only tools where `tool.ownerId === user._id`. They may approve or decline only loans where `loan.lenderId === user._id`, and cancel only loans where `loan.borrowerId === user._id`.
- **admin** can remove any listing, view all loans, and toggle `trustedLender`.
- **user** can create, edit and delete their own listings, and act only on loans involving their own tools or their own borrowing.
- Roles are assigned on the server (seed script, Clerk `publicMetadata` copied into Convex, or an admin mutation). A user can never grant themselves a role.
- Use `internalQuery`, `internalMutation` and `internalAction` for anything that isn't called from the browser. HTTP actions call internal functions only.
- Validate state transitions (for example, only `pending → approved | declined`, and only `approved → returned`). Reject overlapping approved date ranges for the same tool.
- Borrow requests start today or within 90 days and last at most 30 days. A borrower has one live pending request per tool. A pending request whose start date has passed can be declined or cancelled but not approved, and it no longer marks the tool as requested.
- **Public page data:** a dedicated query returns available tools with **name and category only**, never the owner's identity, email or description.
- Hiding a button in the UI is a UX choice, not a security control. The Convex check must exist on its own.

---

## n8n integration

### Workflows (export to `n8n/workflows/*.json`)

1. **Request notification**: a Webhook trigger. A Convex action posts to it whenever a borrow request is created or changes status. The workflow verifies the HMAC signature, then notifies the relevant user (email, Slack, Discord, or a logged mock).
2. **Overdue reminders**: a Schedule trigger, daily. It calls the Convex HTTP endpoint to get overdue loans, sends a reminder to each borrower, and posts the reminder status back to Convex.
3. **Error workflow**: an Error Trigger that logs or alerts on any failed run. Workflows 1 and 2 set it as their error workflow.

### Security, in both directions

- **HMAC-SHA256** over `timestamp + "." + rawBody` with a shared secret. Headers are `X-LendLoop-Signature` and `X-LendLoop-Timestamp`.
- The receiving side recomputes the signature and compares it in **constant time**. It rejects requests with a bad signature, or a timestamp older than 5 minutes (replay protection).
- Convex to n8n: Convex signs, and n8n verifies with a Code or Crypto node before doing anything else.
- n8n to Convex: n8n signs, and the Convex HTTP action verifies before calling any internal function.
- **Data minimization:** payloads carry only what the step needs (loan id, status, recipient contact, tool name, dates). No full user records and no descriptions.
- **Secrets live only in Convex environment variables and n8n credentials or environment.** Never put them in code, and never in exported workflow JSON. Check every export before committing (`grep -i secret n8n/workflows`).

### Reliability

- **Idempotent write-backs:** every reminder write-back carries the `idempotencyKey` `overdue:<loanId>:<YYYY-MM-DD>` for the loan it names. The endpoint refuses any other key, so n8n can't touch Convex's notification rows. Convex looks it up by index and returns the existing record instead of inserting a duplicate.
- Convex sends outbound webhooks from an **action** scheduled with `ctx.scheduler.runAfter(0, …)` after the mutation commits, so a failed webhook never rolls back the user's action. Retry with backoff and record the outcome in `automationEvents`.
- In n8n, turn on **Retry On Fail** for HTTP nodes and attach the error workflow. A failure must never pass silently.

---

## Environment variables

Every variable goes in `.env.example` with a comment, and none of them has a real value.

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | Next.js | Convex API URL (`http://127.0.0.1:3210` locally) |
| `CONVEX_SELF_HOSTED_URL` | `.env.local` | Where the Convex CLI pushes functions (`http://127.0.0.1:3210`) |
| `CONVEX_SELF_HOSTED_ADMIN_KEY` | `.env.local` | Convex CLI admin key, from `docker compose exec backend ./generate_admin_key.sh` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next.js | Clerk frontend key |
| `CLERK_SECRET_KEY` | Next.js | Clerk server key |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Used by `convex/auth.config.ts` |
| `N8N_WEBHOOK_URL` | Convex env | Request-notification webhook URL, in-network (`http://n8n:5678/webhook/<path>`) |
| `N8N_TO_CONVEX_SECRET` / `CONVEX_TO_N8N_SECRET` | Convex env + Docker `.env` (n8n `$env`) | HMAC shared secrets (one per direction) |
| `CONVEX_HTTP_URL` | n8n env | Base URL of the Convex HTTP actions, in-network (`http://backend:3211` by default) |

Convex runs self-hosted in docker compose, so `npx convex env set` targets it through `CONVEX_SELF_HOSTED_URL` and `CONVEX_SELF_HOSTED_ADMIN_KEY`. Convex variables are not read from `.env.local`. Docker `.env` holds the n8n secrets, ports, and image tags. Every variable is listed in `.env.example`.

---

## Commands

```bash
docker compose up -d      # n8n on :5678, Convex API on :3210, HTTP actions on :3211, dashboard on :6791
docker compose exec backend ./generate_admin_key.sh   # admin key for .env.local
npm install
npx convex env set …      # the four Convex env vars, before the first push (see README)
npx convex dev            # push to the self-hosted backend + codegen (keep running)
npx convex run seed:run   # demo users, tools and loans (idempotent)
npm run dev               # Next.js on :3000
npm run lint && npm run typecheck && npm test   # must pass before merging into local
```

---

## Data fetching: TanStack Query, in custom hooks under `hooks/`

Every read and write in the Next.js app goes through **TanStack Query** (`@tanstack/react-query`), wrapped in a custom hook in `hooks/`. Convex is connected with the official adapter, `@convex-dev/react-query`, so queries stay live: Convex pushes updates into the TanStack cache.

- Set it up once in `app/providers.tsx`: create a `ConvexReactClient` and a `ConvexQueryClient`, then a `QueryClient` whose default `queryFn` and `queryKeyHashFn` come from the `ConvexQueryClient`. Call `convexQueryClient.connect(queryClient)`, and wrap the app in `ClerkProvider` → `ConvexProviderWithClerk` → `QueryClientProvider`.
- Reads: `useQuery(convexQuery(api.tools.listAvailable, args))`. Pass `"skip"` as args when the hook must wait (for example, until the user is signed in).
- Writes: `useMutation({ mutationFn: useConvexMutation(api.loans.request) })`. Show errors with a Sonner toast, using the `ConvexError` message.
- Name hooks after the domain action: `useMyListings`, `useRequestLoan`, `useApproveLoan`. One file per domain (`use-tools.ts`, `use-loans.ts`, `use-admin.ts`). Hooks return TanStack's result objects unchanged, so callers get `data`, `isPending` and `error`.
- **Components never import from `convex/react` or call `useQuery` / `useMutation` directly.** They only import from `hooks/`. A non-Convex request (rare) also gets a TanStack hook in `hooks/`.
- Server Components that need data use `fetchQuery` / `preloadQuery` from `convex/nextjs`. That's the only exception to the hooks rule.

---

## Coding conventions

- Small, focused modules. Keep Convex function files organized by domain (`tools.ts`, `loans.ts`, `admin.ts`).
- Validate every Convex function's arguments with `v.*` validators, and every form with `zod` on the client.
- Errors: throw `ConvexError` with a short code and message that's safe to show to users. Never leak internal details or stack traces.
- Don't log personal data (emails, names) in Convex or n8n logs. Log ids instead.
- Fetch and mutate data only through the custom hooks in `hooks/` (see "Data fetching" below). Use Clerk's `<Show when="signed-in">` / `<Show when="signed-out">` (Clerk Core 3 removed `<SignedIn>` and `<SignedOut>`) or `useConvexAuth()` for auth state.
- Comment the *why*, not the *what*.

---

## Required deliverables (keep these up to date)

- [x] App source code
- [x] Exported n8n workflow JSON in `n8n/workflows/`
- [x] `docker-compose.yml` for n8n and self-hosted Convex
- [x] `README.md` with: local setup (including n8n), environment variables, architecture (a diagram is welcome), security and data-minimization decisions
- [x] A **"Running in production"** note: what you'd change (for example managed secrets, Sentry and Datadog, rate limiting, audit logs, queue-backed retries, n8n in queue mode, backups, CI)
- [x] Bonus: recent automation activity shown on each loan

When behavior, setup or a security decision changes, update the README in the same change.

---

## Git workflow: a worktree per task, merged locally into `local`

Paths below are relative to this repo's root. Worktrees live outside the repo, in `../.worktrees/lendloop-nextjs-convex-n8n/<slug>`.

### 0. Keep `local` up to date before every task

Every repo always has a `local` branch, and it must hold the newest work from **both** sides:

- `origin/dev`: what has been pushed to the team's dev branch
- `local`: what has been finished here but not pushed yet

So before every task, and again right before merging a task into `local` (step 2), fetch and bring `origin/dev` into `local`. Never throw away local commits to match the remote, and never reset `local`.

```bash
git fetch origin --prune
git rev-parse --verify -q local >/dev/null || git branch local origin/dev 2>/dev/null || git branch local

# where is local checked out (if anywhere)?
LOCAL_WT=$(git worktree list --porcelain | awk '/^worktree /{w=$2} /^branch refs\/heads\/local$/{print w}')

if git rev-parse --verify -q origin/dev >/dev/null; then
  if git merge-base --is-ancestor origin/dev local; then
    :                                            # local already has everything in origin/dev
  elif git merge-base --is-ancestor local origin/dev; then
    if [ -n "$LOCAL_WT" ]; then git -C "$LOCAL_WT" merge --ff-only origin/dev
    else git fetch . origin/dev:local; fi        # local is only behind: fast-forward
  else                                           # both moved on: merge, never rebase or reset
    if [ -n "$LOCAL_WT" ]; then
      git -C "$LOCAL_WT" merge origin/dev
    else
      SYNC=../.worktrees/lendloop-nextjs-convex-n8n/_sync-local
      git worktree add "$SYNC" local && git -C "$SYNC" merge origin/dev
      # resolve conflicts in $SYNC, commit, then: git worktree remove "$SYNC"
    fi
  fi
else
  echo "origin/dev does not exist yet; local stays as it is"   # say so to the user
fi
```

- Resolve merge conflicts locally, following the same rules as step 2.
- If `local` is checked out somewhere with uncommitted changes, stop and ask the user. Don't stash or overwrite their work.
- `origin/dev` is only ever read. **Never push.** The user pushes `local` by hand.

### 1. Every task runs in a temporary git worktree

Never edit the main checkout directly. For each task the user asks for:

```bash
slug=<short-kebab-task-name>
WT=../.worktrees/lendloop-nextjs-convex-n8n/$slug
git worktree add -b task/$slug "$WT" local
cd "$WT"
```

Branch from `local`, name the branch `task/<slug>`, and do the work and commits inside the worktree.

### 2. Merge into `local`, and resolve conflicts locally

When the task is done and committed:

```bash
# first re-run the step 0 sync so local has the latest origin/dev
# in the worktree: bring in anything that landed on local in the meantime
git merge local
# on conflicts: resolve them here, run lint/typecheck, then commit the merge

# back in the main checkout: fast-forward local to the finished task branch
cd <repo root>
if [ "$(git branch --show-current)" = "local" ]; then
  git merge --ff-only task/$slug
else
  git fetch . task/$slug:local     # fast-forward only; refuses if local has moved on
fi
```

- Resolve every conflict yourself, in the worktree. Never leave `local` half-merged or broken.
- If the main checkout has uncommitted changes on `local`, stop and ask the user. Don't stash or overwrite their work.
- Do not push, open a remote PR or merge request, or touch any remote branch.

### 3. Delete the worktree once it is merged

```bash
git worktree remove "$WT"
# `git branch -d` checks against the checked-out branch (often main), so verify against local instead
git merge-base --is-ancestor task/$slug local && git branch -D task/$slug
git worktree prune
```

Then tell the user the task is merged into `local` and ready for them to push.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

`node_modules/convex/docs/index.md` lists every page.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
