# LendLoop

LendLoop is a neighborhood tool-lending board. Neighbors list the tools they can lend, ask to borrow each other's tools for a date range, and approve, decline, cancel, or return loans. n8n notifies the other party on every loan change and reminds borrowers of overdue loans once a day, and every request between Convex and n8n is signed with HMAC in both directions. The app is Next.js 16 (App Router) with Clerk for sign-in, a self-hosted Convex backend that holds every business rule and access check, and n8n for automation. One `docker-compose.yml` runs Convex and n8n locally.

## Review it in five minutes

1. Run the backend tests. They need Node.js only, not Docker or Clerk.

   ```bash
   npm install
   npm test
   ```

   Vitest runs 106 tests in 10 files. The backend suites use `convex-test`, an in-memory Convex backend. [Testing](#testing) lists what each file covers.

2. Read five files, in this order:
   - `convex/lib/loanRules.ts` has the loan lifecycle as one `TRANSITIONS` table, plus the date and availability rules.
   - `convex/lib/auth.ts` has the guards that every signed-in Convex function starts with.
   - `convex/http.ts` checks the HMAC signature before it parses a body, then validates the body with strict schemas.
   - `convex/notifications.ts` signs each outbound loan event and retries it with backoff.
   - `n8n/workflows/request-notification.json` verifies the signature inside n8n before anything else runs.

3. Read [Security and data minimization](#security-and-data-minimization) and [Running in production](#running-in-production). The second one lists the known gaps.

To run the whole stack, follow [Run it locally](#run-it-locally), then [See the automation work](#see-the-automation-work).

## What the app does

- **Public page.** The tagline "Borrow what you need. Lend what you don't.", the tools that are free right now (name and category only), and a **Sign in to lend or borrow** button.
- **All tools.** Every listing with its availability (**Available**, **Requested**, or **On loan**) and a category filter. A tool's detail sheet shows the booked dates.
- **Borrowing.** The borrow dialog disables booked days and explains a bad range before it reaches the backend.
- **My listings**, **My requests**, and **Incoming requests.** Create, edit, and delete your listings. Approve or decline requests for your tools, cancel your own requests, and mark loans returned.
- **Admin.** **All loans** with a status filter, removal of any listing, and a **Users** page that marks a lender as "Trusted Lender".
- **Automation activity.** Each loan row shows what n8n last did for it, such as "Reminder sent · 2 days ago".
- **Keyboard.** `⌘K` or `Ctrl+K` opens the command menu. `N` opens a new listing. On **All tools**, `/` focuses search, `F` opens the filter, `J` and `K` move the selection, and `Enter` opens a tool.

The UI uses shadcn/ui and follows the rules in [DESIGNS.md](DESIGNS.md). The engineering rules are in [AGENTS.md](AGENTS.md).

## Run it locally

Docker runs the Convex backend, the Convex dashboard, and n8n. Next.js runs on your machine, or as a production build in Docker (see [Production build in Docker](#production-build-in-docker)), and Clerk stays a hosted service. You don't need a Convex cloud account or a tunnel.

### Prerequisites

- Docker with Compose v2.
- Node.js 22.13 or later, with npm. The `convex`, `vitest`, and `eslint` packages require it. Lint, typecheck, tests, and build pass on Node.js 22.14.0.
- A Clerk development instance with the [Convex integration](https://dashboard.clerk.com/apps/setup/convex) activated. `ConvexProviderWithClerk` asks Clerk for a token from the JWT template named `convex`, and LendLoop reads the `email`, `name`, and `email_verified` claims from it. Note three values from Clerk: the publishable key, the secret key, and the Frontend API URL (`https://<your-app>.clerk.accounts.dev`).

### Set up and start

Run every command from the repository root.

1. Create the Docker `.env` and fill its three secrets.

   ```bash
   cp .env.example .env
   for name in N8N_ENCRYPTION_KEY CONVEX_TO_N8N_SECRET N8N_TO_CONVEX_SECRET; do
     sed -i.bak "s/^$name=.*/$name=$(openssl rand -hex 32)/" .env
   done
   rm .env.bak
   ```

2. Start Convex and n8n.

   ```bash
   docker compose up -d
   docker compose ps
   ```

   Wait until `backend` and `n8n` show `(healthy)`.

3. Create `.env.local` with a Convex admin key. The backend creates its instance secret on first start, and `generate_admin_key.sh` derives the CLI admin key from it.

   ```bash
   cat > .env.local <<EOF
   NEXT_PUBLIC_CONVEX_URL=http://127.0.0.1:3210
   CONVEX_SELF_HOSTED_URL=http://127.0.0.1:3210
   CONVEX_SELF_HOSTED_ADMIN_KEY=$(docker compose exec -T backend ./generate_admin_key.sh | grep '^convex-self-hosted|')
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_replace-me
   CLERK_SECRET_KEY=sk_test_replace-me
   EOF
   ```

   Then replace the two Clerk values with the keys from your Clerk instance.

4. Install the dependencies.

   ```bash
   npm install
   ```

5. Set the four Convex environment variables. `convex/convex.config.ts` declares them, so the first push fails until all four are set. Replace the Clerk URL with your Frontend API URL.

   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
   npx convex env set N8N_WEBHOOK_URL http://n8n:5678/webhook/lendloop-request
   npx convex env set CONVEX_TO_N8N_SECRET "$(grep '^CONVEX_TO_N8N_SECRET=' .env | cut -d= -f2)"
   npx convex env set N8N_TO_CONVEX_SECRET "$(grep '^N8N_TO_CONVEX_SECRET=' .env | cut -d= -f2)"
   ```

   The last two commands copy the secrets from `.env`, so Convex and n8n hold the same values. `N8N_WEBHOOK_URL` uses the compose service name and the container port, because the Convex backend calls n8n over the compose network.

6. Push the Convex functions to the self-hosted backend.

   ```bash
   npx convex dev --once
   ```

   To push again on every save, run `npx convex dev` without `--once` in its own terminal.

7. Seed the demo data. The seed creates Alice, Bob, and Carol (`<name>@example.com`), six tools, and five loans, one of them overdue. It sends no notifications, and running it again changes nothing.

   ```bash
   npx convex run seed:run
   ```

8. Import and publish the three n8n workflows. Each file has a fixed workflow id, so running the script again updates the workflows instead of adding copies.

   ```bash
   ./scripts/n8n-import.sh
   ```

9. Start Next.js, open http://localhost:3000, and sign in.

   ```bash
   npm run dev
   ```

10. Make yourself an admin. Your user row exists only after your first sign-in, so run this after step 9.

    ```bash
    npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
    ```

    `users:setRole` is an internal function, so only the CLI, which holds the admin key, can call it. The sidebar then shows **All loans** and **Users**.

### Local URLs

| Service | URL | Notes |
| --- | --- | --- |
| Next.js app | http://localhost:3000 | `npm run dev` |
| Next.js app, production build | http://127.0.0.1:3000 | `docker compose --profile prod up -d --build`. Move it with `WEB_PORT` |
| Convex API | http://127.0.0.1:3210 | Used by the browser, the Next.js server, and the CLI |
| Convex HTTP actions | http://127.0.0.1:3211 | n8n calls `http://backend:3211` inside the compose network |
| Convex dashboard | http://127.0.0.1:6791 | Log in with `CONVEX_SELF_HOSTED_ADMIN_KEY` from `.env.local` |
| n8n editor | http://127.0.0.1:5678 | Asks you to create an owner account on the first visit. Only the execution links in the demo need it |

Every Docker port binds to `127.0.0.1`. To move one, set `N8N_PORT`, `CONVEX_PORT`, `CONVEX_SITE_PORT`, `CONVEX_DASHBOARD_PORT`, or `WEB_PORT` in `.env`. If you change `CONVEX_PORT`, change both URLs in `.env.local` too.

### Production build in Docker

The `web` service builds the app with `next build` and runs the standalone server in a container. It sits behind the `prod` profile, so a plain `docker compose up -d` doesn't start it.

1. Add `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` to `.env`. Compose reads only `.env`, not `.env.local`.
2. Push the Convex functions first (`npx convex dev --once`, step 6 above). The container only serves the app.
3. Build and start it.

   ```bash
   docker compose --profile prod up -d --build
   ```

4. Open http://127.0.0.1:3000.

The container and `npm run dev` both want port 3000, so stop the dev server first or set `WEB_PORT=3100` in `.env`. The browser bundle gets `http://127.0.0.1:${CONVEX_PORT}` at build time. The server reaches Convex at `http://backend:3210` inside the compose network, through `CONVEX_SERVER_URL`. Change a `NEXT_PUBLIC_*` value or `CONVEX_PORT` and you need `--build` again, because those values are baked into the bundle.

### Troubleshooting

**`docker compose up` fails with "all predefined address pools have been fully subnetted".** Docker has no free subnet for the `lendloop_default` network. Create `docker-compose.override.yml` next to `docker-compose.yml` with a fixed subnet that is free on your machine. Docker Compose reads the file automatically.

```yaml
networks:
  default:
    ipam:
      config:
        - subnet: 10.77.0.0/24
```

The file is specific to your machine, so keep it out of commits, for example with `echo docker-compose.override.yml >> .git/info/exclude`. Then run `docker compose up -d` again.

**Port 5678 is already taken.** Set `N8N_PORT=5690`, or any free port, in `.env` and run `docker compose up -d`. The editor moves to that port. Convex still calls n8n at `http://n8n:5678` inside the compose network, so `N8N_WEBHOOK_URL` stays the same.

**`n8n execute` fails with "n8n Task Broker's port 5679 is already in use".** The CLI starts its own n8n process, and the running n8n already holds port 5679. Pass `-e N8N_RUNNERS_BROKER_PORT=5681`, as the commands below do.

**The first sign-in shows "Your sign-in token has no email".** The `convex` JWT template in Clerk has no `email` claim. In the Clerk dashboard, open **Configure**, then **JWT templates**, then `convex`, and add these claims next to the existing ones:

```json
{
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}",
  "name": "{{user.full_name}}"
}
```

Save, then sign out and back in so Clerk issues a new token. `name` is optional. `email_verified` turns on the "verify your email first" check in `users.store`.

**You ran `docker compose down -v`.** The volumes held the Convex instance secret, the Convex data and environment, and the n8n workflows. Repeat steps 3 and 5 to 8.

## See the automation work

Each mock notification, reminder, and alert prints one line that contains `[lendloop]` and a JSON object. Email addresses in those lines are masked, for example `c***@example.com`.

### Send a loan event to n8n

1. Follow the n8n log in one terminal.

   ```bash
   docker compose logs -f n8n
   ```

2. In a second terminal, request a tool. In the app, open **All tools**, pick a seed tool, and borrow it. Or request Carol's stand mixer as Bob from the CLI, without a browser:

   ```bash
   BOB='{"subject":"bob","issuer":"https://seed.lendloop.local","tokenIdentifier":"https://seed.lendloop.local|bob","name":"Bob Okafor","email":"bob@example.com"}'
   TOOL=$(npx convex run --identity "$BOB" tools:list '{"category":"kitchen"}' | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8"))[0]._id')
   START=$(node -p 'new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)')
   END=$(node -p 'new Date(Date.now() + 8 * 864e5).toISOString().slice(0, 10)')
   LOAN=$(npx convex run --identity "$BOB" loans:request "{\"toolId\":\"$TOOL\",\"startDate\":\"$START\",\"endDate\":\"$END\"}")
   ```

3. The log shows the lender's notification:

   ```text
   [Workflow "LendLoopNotify01"][Node "Send mock notification"] '[lendloop] notification {"channel":"email (mock)","to":"c***@example.com","subject":"New request to borrow your Stand mixer","dates":"2026-12-20 to 2026-12-21","event":"loan.requested",...}'
   ```

   Convex records the outcome in `automationEvents` (`npx convex data automationEvents`). The loan row shows "Notification sent · just now" under **All loans** if you are an admin, or under **My requests** if you borrowed the tool in the app.

4. Cancel the request to see a second event, "A request for your Stand mixer was cancelled".

   ```bash
   npx convex run --identity "$BOB" loans:cancel "{\"loanId\":$LOAN}"
   ```

### Run the overdue reminders now

The schedule runs every day at 09:00 in `TIMEZONE`. To run it now:

```bash
docker compose exec -e N8N_RUNNERS_BROKER_PORT=5681 n8n n8n execute --id=LendLoopOverdue1
```

The CLI run is its own n8n process, so it prints the execution, including each `[lendloop] reminder` line, in this terminal and not in `docker compose logs`. The seed's overdue loan is the socket set that Bob borrowed from Carol. As an admin, open **All loans**. The socket set row shows **Overdue** and "Reminder sent · just now".

Run the command again. The printed execution shows `"loans": []` for **Fetch overdue loans**, because Convex skips loans that already have a reminder for today.

### Make the error workflow fire

Point one run at a closed port. The `-e` override applies only to this CLI process, so there is nothing to undo.

```bash
docker compose exec -e CONVEX_HTTP_URL=http://127.0.0.1:9 -e N8N_RUNNERS_BROKER_PORT=5681 n8n n8n execute --id=LendLoopOverdue1
```

**Fetch overdue loans** fails three times, 5 seconds apart. The run then fails, and the error workflow prints a mock ops alert as the last line:

```text
[Workflow "LendLoopErrors01"][Node "Log mock alert"] '[lendloop] alert {"severity":"error","channel":"ops alert (mock)","workflow":"LendLoop: overdue reminders","workflowId":"LendLoopOverdue1","failedNode":"Fetch overdue loans","executionId":"32","executionUrl":"http://127.0.0.1:5678/workflow/LendLoopOverdue1/executions/32","mode":"cli","error":"The service refused the connection - perhaps it is offline",...}'
```

Sign in to the n8n editor and open `executionUrl` to inspect the failed run.

### Watch Convex retry a notification

```bash
docker compose stop n8n
```

Request a tool, in the app or with the CLI commands above. The loan row shows "Notification failed". Convex retries after 15, 30, 60, and 120 seconds, so start n8n again within 3 minutes. The next retry turns the row into "Notification sent".

```bash
docker compose start n8n
```

### Send an unsigned request

```bash
curl -i -X POST http://127.0.0.1:5678/webhook/lendloop-request -H 'Content-Type: application/json' -d '{}'
```

n8n answers `401` with `{"error":"unauthorized"}`. To send a signed request to the Convex endpoints from your shell, follow "Test from the host" in [docs/integration.md](docs/integration.md).

## Environment variables

Variables live in three places, in the same order as `.env.example`. None of them has a real value in the repository.

**Docker `.env`**, read by docker compose for n8n, the Convex containers, and the production Next.js container:

| Variable | Required | Purpose |
| --- | --- | --- |
| `N8N_ENCRYPTION_KEY` | Yes | Encrypts credentials in the n8n volume. Keep it stable, because changing it locks n8n out of saved credentials |
| `CONVEX_TO_N8N_SECRET` | Yes | HMAC secret for Convex to n8n. n8n reads it as `$env.CONVEX_TO_N8N_SECRET`. Must equal the Convex env value |
| `N8N_TO_CONVEX_SECRET` | Yes | HMAC secret for n8n to Convex. n8n reads it as `$env.N8N_TO_CONVEX_SECRET`. Must equal the Convex env value |
| `TIMEZONE` | No, default `UTC` | Time zone of the 09:00 schedule, of the day the overdue run asks about, and of the n8n logs |
| `N8N_PORT` | No, default `5678` | Host port of the n8n editor |
| `CONVEX_PORT` | No, default `3210` | Host port of the Convex API |
| `CONVEX_SITE_PORT` | No, default `3211` | Host port of the Convex HTTP actions |
| `CONVEX_DASHBOARD_PORT` | No, default `6791` | Host port of the Convex dashboard |
| `WEB_PORT` | No, default `3000` | Host port of the production Next.js container (`--profile prod`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Only for `--profile prod` | Clerk keys for the production Next.js container. Same values as in `.env.local` |
| `CONVEX_HTTP_URL` | No, default `http://backend:3211` | Base URL that n8n uses for the Convex HTTP actions |
| `N8N_IMAGE_TAG` | No, default `3.5.6` | n8n image tag |
| `CONVEX_IMAGE_TAG` | No, defaults to a pinned commit SHA | One tag for both the backend and dashboard images |

**`.env.local`**, read by Next.js and the Convex CLI:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | Convex API as the browser reaches it, `http://127.0.0.1:3210` |
| `CONVEX_SELF_HOSTED_URL` | Where the Convex CLI pushes functions and runs commands, `http://127.0.0.1:3210` |
| `CONVEX_SELF_HOSTED_ADMIN_KEY` | Output of `docker compose exec backend ./generate_admin_key.sh`, the line that starts with `convex-self-hosted\|` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk frontend key |
| `CLERK_SECRET_KEY` | Clerk server key |

**Convex env**, set with `npx convex env set NAME value`. Convex functions don't read `.env` files, and `convex/convex.config.ts` makes a push fail while one of these is missing.

| Variable | Purpose |
| --- | --- |
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL, read by `convex/auth.config.ts` |
| `N8N_WEBHOOK_URL` | Request-notification webhook, `http://n8n:5678/webhook/lendloop-request` |
| `CONVEX_TO_N8N_SECRET` | Same value as in `.env`. Convex signs outbound events with it |
| `N8N_TO_CONVEX_SECRET` | Same value as in `.env`. Convex verifies n8n's requests with it |

## Architecture

```mermaid
flowchart LR
    browser(["Browser"])
    clerk["Clerk<br/>hosted sign-in"]
    nextjs["Next.js 16 on the host<br/>localhost:3000"]

    subgraph compose ["docker compose, project lendloop"]
        convex["Convex backend<br/>API :3210, HTTP actions :3211"]
        dashboard["Convex dashboard<br/>:6791"]
        n8n["n8n<br/>:5678"]
    end

    browser -->|"sign in"| clerk
    browser -->|"page requests"| nextjs
    nextjs -->|"fetchQuery tools.listPublic"| convex
    browser -->|"WebSocket queries and mutations<br/>with the Clerk JWT"| convex
    convex -->|"fetches signing keys for the JWT"| clerk
    convex -->|"signed POST /webhook/lendloop-request<br/>CONVEX_TO_N8N_SECRET"| n8n
    n8n -->|"signed POST /n8n/overdue-loans<br/>and /n8n/automation-events<br/>N8N_TO_CONVEX_SECRET"| convex
    dashboard -->|"admin key"| convex
```

- The public page (`app/page.tsx`) is a Server Component. It calls `tools.listPublic` with `fetchQuery` on every request.
- Signed-in pages are client components. They call Convex over a WebSocket with the Clerk token, through TanStack Query hooks.
- Convex checks the Clerk JWT against `CLERK_JWT_ISSUER_DOMAIN`. Every business rule and access check runs in Convex.
- Convex calls n8n at `http://n8n:5678`, and n8n calls Convex at `http://backend:3211`, both over the compose network. [docs/integration.md](docs/integration.md) is the full contract: endpoints, signing, payloads, status codes, and retries.

### Data model

| Table | Fields | Notes |
| --- | --- | --- |
| `users` | `tokenIdentifier`, `name`, `email`, `role`, `trustedLender` | `users.store` creates the row on first sign-in, always with role `user` |
| `tools` | `ownerId`, `name`, `category`, `condition`, `description` | No status field |
| `loans` | `toolId`, `toolName`, `borrowerId`, `lenderId`, `startDate`, `endDate`, `status`, `decidedAt`, `returnedAt` | `toolName` is a snapshot, so loan history survives a deleted tool. Dates are UTC calendar days, `YYYY-MM-DD`, both inclusive |
| `automationEvents` | `loanId`, `kind`, `status`, `idempotencyKey`, `attempt`, `detail`, `updatedAt` | One row per idempotency key. The loan rows' activity line reads it |

Lookups by owner, category, borrower, lender, status, and idempotency key use the indexes in `convex/schema.ts`, and full lists are capped with `take`. Every literal union, such as categories, conditions, statuses, and roles, lives once in `convex/model.ts` with its UI label.

A tool has no stored availability. `availabilityOf` in `convex/lib/loanRules.ts` derives it from the tool's loans on every read. A tool is **On loan** if an approved loan has started, including an overdue one. It is **Requested** if a pending request starts today or later. Otherwise it is **Available**. An approved loan that starts later blocks only its own dates. A stored status would have to be updated by every transition and could drift from the loans. A derived one can't drift.

### Loan lifecycle

The `TRANSITIONS` table in `convex/lib/loanRules.ts` is the only place that defines the lifecycle:

| From | To | Who can make the move |
| --- | --- | --- |
| `pending` | `approved` | The lender |
| `pending` | `declined` | The lender, or the system |
| `pending` | `cancelled` | The borrower |
| `approved` | `returned` | The lender or the borrower |

`declined`, `cancelled`, and `returned` are final. "The system" is the app acting for the lender. It declines the pending requests that overlap a loan the lender just approved, and the pending requests of a removed tool. `assertTransition` refuses every other move, and the UI offers only the moves that `nextStatuses` returns for the viewer.

The lifecycle comes with these rules:

- A request starts today or within 90 days, lasts at most 30 days, and can't overlap an approved loan. You can't borrow your own tool.
- A borrower has at most one live pending request per tool.
- Approving re-checks overlap against loans approved since the request was made.
- A pending request whose start date has passed is lapsed. It can be declined or cancelled but not approved, and it no longer marks the tool as requested.
- A tool with an approved loan can't be removed until the loan is returned.
- Every transition queues a notification to the party who did not act.

### Access control

| Functions | Who can call them | Check |
| --- | --- | --- |
| `tools.listPublic` | Anyone | None. Returns `_id`, `name`, and `category` of tools free right now |
| `users.me` | Anyone | Returns `null` when signed out, and only your own row otherwise |
| `users.store` | Any signed-in user | Identity from the token. Creates the row with role `user` and never changes a role |
| `tools.list`, `tools.mine`, `tools.create`, `loans.mine`, `loans.incoming`, `loans.request` | Signed-in users | `requireUser` |
| `tools.update`, `tools.remove` | The tool's owner | `requireOwnedTool` |
| `loans.approve`, `loans.decline`, `loans.cancel`, `loans.markReturned` | The loan's borrower or lender | `requireUser`, then `partyOf`, then the `TRANSITIONS` table |
| `admin.allLoans`, `admin.listUsers`, `admin.removeTool`, `admin.setTrustedLender` | Admins | `requireAdmin` |
| `users.setRole`, `seed.run`, and everything in `convex/notifications.ts` and `convex/integration.ts` | The CLI and other Convex functions | Internal functions. The browser can't call them |

`proxy.ts` sends signed-out visitors away from app routes, and the `AdminOnly` component hides admin pages from non-admins. Both are UX only. The Convex checks stand on their own, and `convex/admin.test.ts` calls every admin function as a non-admin and as a signed-out caller.

### Data fetching

Components never call Convex directly. Every read and write goes through a TanStack Query hook in `hooks/`, one file per domain (`use-tools.ts`, `use-loans.ts`, `use-admin.ts`, and `use-current-user.ts`). The `@convex-dev/react-query` adapter connects the two, so query results stay live. Convex pushes each change into the TanStack cache, and the components that read it re-render. Hooks pass `"skip"` until the signed-in user's row exists, and admin hooks skip for non-admins. A failed mutation shows its `ConvexError` message in a toast. The public page is the one exception, because it renders on the server with `fetchQuery`.

### Repository layout

```text
app/
  page.tsx                  public landing page
  providers.tsx             Clerk, Convex, and TanStack Query providers
  (app)/                    signed-in pages: tools, listings, requests, incoming, admin/loans, admin/users
components/                 app components, built from the shadcn/ui components in components/ui/
hooks/                      every data hook (TanStack Query), one file per domain
lib/                        client helpers: date formats, relative times, borrow-range checks
convex/
  schema.ts                 tables and indexes
  model.ts                  literal unions, labels, and limits
  convex.config.ts          declares the four Convex environment variables
  auth.config.ts            the Clerk issuer
  tools.ts loans.ts users.ts admin.ts
                            public functions by domain
  notifications.ts          signed outbound loan events with retries
  http.ts                   signed HTTP endpoints for n8n
  integration.ts            internal functions behind those endpoints
  seed.ts                   demo data
  lib/                      guards, loan rules, lending, read models, HMAC, dates, errors
  *.test.ts                 convex-test suites
n8n/workflows/              exported workflows: request notification, overdue reminders, error handler
scripts/                    n8n-import.sh and n8n-export.sh
docs/integration.md         the n8n contract
proxy.ts                    Clerk middleware (Next.js 16 renamed middleware.ts to proxy.ts)
docker-compose.yml          Convex backend, Convex dashboard, and n8n
```

## Security and data minimization

### Identity and roles

- Every Convex function takes the caller's identity from `ctx.auth.getUserIdentity()`. No public function accepts the caller's user id, owner id, or role as an argument.
- Every public function except `tools.listPublic`, `users.me`, and `users.store` starts with a guard from `convex/lib/auth.ts`. `requireUser` throws without a user row, `requireAdmin` throws unless the role is `admin`, and `requireOwnedTool` throws unless the caller owns the tool. Loan moves also check that the caller is the borrower or the lender, and that the `TRANSITIONS` table allows the move for that party.
- Roles change only through the internal `users:setRole`, which needs the Convex admin key. `users.store` creates every user as `user`, and a later sign-in never resets or raises a role.
- `users.store` refuses a sign-in whose token says `email_verified` is false, and stores emails lowercased.
- Functions throw `ConvexError` values with a fixed code and a message written for users. The UI shows only that message, and a generic "Something went wrong" for any other error.

### What each person can see

- The public query `tools.listPublic` returns only `_id`, `name`, and `category`, and only for tools that are free right now. It never returns the owner, the description, or loan data.
- Tool and loan rows show other users by display name and trust badge only, never by email (`convex/lib/rows.ts`). The admin user list returns names, not emails, because an admin needs to recognize a lender, not contact them.
- No page shows another user's email. The only email in the UI is your own, in Clerk's user menu.

### Signed requests in both directions

- Both directions sign `${timestamp}.${rawBody}` with HMAC-SHA256. The hex digest goes in `X-LendLoop-Signature`, and the Unix time in `X-LendLoop-Timestamp`. The timestamp is inside the signed string, so an old body can't be replayed with a fresh timestamp.
- The receiver refuses a timestamp more than 300 seconds from its clock, in either direction.
- Convex compares signatures in constant time (`constantTimeEqual` in `convex/lib/hmac.ts`). n8n uses `crypto.timingSafeEqual`.
- Each direction has its own secret. A leak of one secret exposes one direction, not both.
- Both receivers verify before they parse. `convex/http.ts` reads at most 16 KB, verifies the signature, and only then parses JSON. The n8n webhook keeps the raw body (the Webhook node's **Raw Body** option) and verifies those exact bytes before it parses them.
- Convex doesn't follow redirects on the outbound call, so a signed payload can't reach a URL nobody configured. The call times out after 10 seconds.
- Both sides answer a bad signature with a plain `401 {"error":"unauthorized"}`. Convex logs the reason and n8n keeps it in the execution data. Neither returns it to the caller.

### Input at the HTTP boundary

- Both Convex endpoints parse bodies with `z.strictObject`, so an unknown field is a 400.
- `POST /n8n/overdue-loans` refuses an `asOf` later than tomorrow (UTC). A future date would turn current loans into "overdue" ones and hand out their borrowers' emails early.
- `POST /n8n/automation-events` accepts only `kind: "overdue_reminder"` and only the key `overdue:<loanId>:<YYYY-MM-DD>` for the `loanId` in the same body. n8n can't write Convex's own notification rows or another loan's rows.
- The n8n webhook checks the payload shape and that `idempotencyKey` equals `<loanId>:<status>` for the event before it sends anything.

### What leaves Convex

The loan-event payload to n8n has exactly seven fields: `event`, `loanId`, `toolName`, `startDate`, `endDate`, `recipient` (`name` and `email`), and `idempotencyKey`. The recipient is the only personal data, and it is the one person who needs the message. Descriptions, owner details, and the other party's contact details are never sent.

Each loan in the overdue response has `loanId`, `toolName`, `endDate`, `daysOverdue`, `borrower` (`name` and `email`), and `idempotencyKey`.

### Secrets

- The HMAC secrets live only in the Docker `.env`, which compose passes into the n8n container's environment, and in Convex env. The Clerk keys and the Convex admin key live in `.env.local`. Both files are gitignored, and `.env.example` holds placeholders.
- The workflows hold no secret values. Code nodes read `$env.CONVEX_TO_N8N_SECRET` and `$env.N8N_TO_CONVEX_SECRET`, and no node uses an n8n credential.
- `scripts/n8n-export.sh` rebuilds each exported file from `id`, `name`, `nodes`, `connections`, and `settings`, and sets `active` to false. Version ids, timestamps, sharing, and workflow static data, which holds the webhook's delivered keys, never reach the repository.
- To check an export, run `grep -rE '[0-9a-f]{32,}' n8n/workflows`. It prints nothing today.

### Logs

- n8n prints recipient addresses masked, for example `c***@example.com`. The error workflow replaces every email in an error message with `[email]` and caps the message at 300 characters.
- Convex logs loan ids and failure codes, never names or emails. The `detail` field of `automationEvents` holds short codes such as `http_404` or `timeout`.

### Network exposure

- Every Docker port binds to `127.0.0.1`, so Convex, its dashboard, and n8n aren't reachable from the local network.
- n8n runs with diagnostics and personalization off, and its Code nodes can load only the `crypto` built-in module.

## Reliability

- **Idempotency keys.** Every automation outcome has a key, and `upsertAutomationEvent` keeps one `automationEvents` row per key. A loan event's key is `<loanId>:<status>`, which is unique because a loan enters each status at most once. A reminder's key is `overdue:<loanId>:<YYYY-MM-DD>`, so a loan gets at most one reminder per day. A `sent` row is final. A repeat updates a `failed` row, so a later success clears the failure.
- **A user's action never waits for n8n.** The mutation queues the notification with `ctx.scheduler.runAfter(0, ...)` in the same transaction as the loan change. It is sent only if the change commits, and an n8n outage can't fail or roll back the change.
- **Convex retries.** Each loan event gets at most 5 attempts, with waits of 15, 30, 60, and 120 seconds. Every attempt updates the same row with its `attempt` number and failure `detail`. Convex retries timeouts, network errors, 5xx, 408, 429, and 404, because n8n answers 404 while the workflow is inactive. It doesn't retry other 4xx answers, redirects, or a missing secret, because the same request would fail the same way. The retry is scheduled in the mutation that records the failure, so the two commit together.
- **The webhook answers last.** The request-notification workflow responds from its final node, after the mock send. A 2xx means the notification went out, so `sent` in Convex means delivered.
- **n8n dedupes.** Delivery is at least once, because a lost 2xx makes Convex send the same key again. The workflow remembers each delivered key for 24 hours in its static data and answers a repeat with 200 without sending again.
- **n8n retries.** Both HTTP Request nodes in the overdue workflow have **Retry On Fail** on, with 3 tries 5 seconds apart and a 10-second timeout. A retry resends the same signature, and the whole retry run stays inside the 300-second signature window.
- **Every failure is visible.** Both workflows name `LendLoop: error handler` as their error workflow. It logs a mock ops alert with the workflow, the failed node, and a link to the execution. `scripts/n8n-import.sh` publishes the error handler too, because n8n 3.x runs an error workflow only while it is published.
- **The overdue run can run again.** Convex skips loans that already have a `sent` reminder for that day, so a second run on the same day sends nothing and creates no rows. A loan whose reminder failed comes back on the next run. Reminded loans are skipped before the 200-loan batch limit, so a call after the write-backs returns the next batch.

## Testing

`npm test` runs 106 tests in 10 files with Vitest, in the edge runtime. The Convex suites use `convex-test`, an in-memory Convex backend.

| File | Tests | What it covers |
| --- | --- | --- |
| `convex/loans.test.ts` | 31 | Request rules, every allowed and refused transition, auto-decline on approve, lapsed requests, and loan lists |
| `convex/http.test.ts` | 22 | Wrong, stale, missing, and tampered signatures on both endpoints, strict schemas, the `asOf` limit, idempotent write-backs, the overdue-key scope, and batching |
| `convex/lib/hmac.test.ts` | 13 | The signed string, each rejection reason, and the constant-time compare |
| `convex/notifications.test.ts` | 9 | Payload fields and recipients, retries with backoff, giving up after 5 attempts, no retry on 401, an unset secret, and no resend after `sent` |
| `convex/tools.test.ts` | 8 | Owner checks, signed-out callers, length limits, the public query's fields, derived availability, and removal rules |
| `convex/users.test.ts` | 6 | First sign-in, roles only from `setRole`, and unverified emails |
| `convex/admin.test.ts` | 6 | Non-admin and signed-out callers refused, removal, all loans, and trusted lenders |
| `lib/format.test.ts` | 5 | Loan timing and relative-time labels |
| `lib/borrow-range.test.ts` | 5 | The borrow dialog's checks, which mirror the backend's request rules |
| `convex/seed.test.ts` | 1 | The seed is idempotent and has exactly one overdue loan |

The other checks:

```bash
npm run lint
npm run typecheck
npm run build
```

`npm run typecheck` runs `next typegen` and then `tsc --noEmit`. `npm run build` needs the `.env.local` from step 3.

The n8n workflows and the UI have no automated tests. I checked them by hand with the steps in [See the automation work](#see-the-automation-work).

## Running in production

### What I would change

- **Hosting.** Use managed Convex, or keep Convex self-hosted on Postgres with scheduled backups instead of the local volume. Run n8n in queue mode with Postgres and Redis, so executions run on workers that scale apart from the editor.
- **Secrets.** Keep secrets in a secrets manager and inject them at deploy time. Rotate the HMAC secrets by having each receiver accept the current and the previous secret for a short overlap.
- **n8n secret access.** Code nodes read the HMAC secrets from `$env`, which needs `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`. That setting lets any Code node read the container's whole environment, including `N8N_ENCRYPTION_KEY`. In production I would block environment access again and move the HMAC step out of Code nodes, for example into a small verifying proxy in front of the webhook that holds the secrets.
- **Real senders.** Replace the two mock Code nodes with n8n's Send Email node (for example through Amazon SES) or a Slack node, and map each send result to the `sent` or `failed` status that the write-back already carries.
- **Monitoring.** Add Sentry to the Next.js client and server. Ship Convex and n8n logs to Datadog, with monitors on `failed` rows in `automationEvents` and on error-workflow alerts. Send the error workflow's alert to a real channel.
- **Rate limits.** Limit the HTTP actions per source and alert on repeated signature failures. Limit mutations per user, for example with the `@convex-dev/rate-limiter` component.
- **Audit log.** Write an append-only audit row in the same mutation as each admin action (`admin.removeTool`, `admin.setTrustedLender`, and `users:setRole`), with the actor, the target, and the before and after values. Infrastructure changes go to CloudTrail.
- **CI.** Run lint, typecheck, tests, build, and a secret scan of `n8n/workflows` on every pull request, and deploy Convex from CI with a deploy key.
- **Lapsed requests.** Add a daily Convex cron that declines pending requests whose start date has passed and tells the borrower.
- **Paging.** Replace the fixed list caps with cursor pagination (`.paginate()`).
- **Signed string.** Sign the method and path along with the timestamp and body, so a signature for one endpoint can't be used on another. Remember each signature for its 300-second window and refuse repeats.
- **Account deletion.** Handle Clerk's `user.deleted` webhook and delete or anonymize that user's rows. Purge old `automationEvents` rows on a schedule.

On AWS, which fits the wider role, that maps to the following services:

| Piece | AWS service |
| --- | --- |
| Next.js | Amplify Hosting, or ECS on Fargate behind CloudFront |
| n8n | ECS on Fargate (main process and workers), RDS for PostgreSQL, ElastiCache for Redis |
| Self-hosted Convex | ECS on Fargate with RDS for PostgreSQL and automated snapshots |
| Secrets | Secrets Manager with scheduled rotation |
| Email | Amazon SES |
| Rate limits at the edge | AWS WAF rate-based rules |
| Audit | CloudTrail for infrastructure, plus the app's own audit table |

### Known gaps

- Lapsed pending requests never expire. They stop blocking the tool and can't be approved, but they stay pending until someone declines or cancels them.
- On a page left open across midnight UTC, availability stays stale until the data changes or the page remounts. Convex re-runs a query when its data changes, not when the date does.
- Lists stop at 100 rows (**My requests** and **Incoming requests**) or 200 rows (tools, **All loans**, and **Users**), with no cursor.
- One overdue run handles one batch of 200 loans. The next batch waits for the next run.
- The webhook's dedupe ledger lives in workflow static data, and re-importing the workflows resets it. A duplicate notification is then possible inside Convex's retry window.
- `email_verified` is enforced only if the Clerk JWT template includes the claim.
- A captured signed request can be replayed within its 300-second window. Nothing remembers signatures yet.
- Any n8n Code node can read the container's environment, as described above.

## Decisions and trade-offs

| Decision | Why | What it costs |
| --- | --- | --- |
| Self-hosted Convex in docker compose instead of Convex cloud | One `docker compose up -d` runs the whole backend, with no cloud account or tunnel, and n8n reaches Convex over the compose network | Three containers to run locally, and production needs managed Convex or Postgres with backups |
| Mock notifications in n8n Code nodes | You can see every delivery in a log line without setting up SMTP or Slack | Real delivery means replacing two nodes |
| Availability derived from loans | A stored status would need updating on every transition and could drift | Each tool row reads that tool's loans by index, and a date change alone doesn't re-run a query |
| TanStack Query hooks over the Convex adapter | One data layer with `data`, `isPending`, and `error` for every call, still live through `@convex-dev/react-query` | One more dependency, and the adapter is at version 0.1 |
| Notifications from a scheduled action | n8n downtime can't fail or roll back a user's action | Delivery is at least once, so n8n dedupes by key |
| HMAC in n8n Code nodes, secrets from `$env` | The webhook must verify the exact raw bytes, and Code nodes can't read n8n credentials | Code nodes can read the whole n8n environment |
| One secret per direction | A leaked secret exposes one direction only | Two secrets to set and rotate |
| Loan dates as UTC calendar-day strings | ISO days compare as strings, with no time-zone math | "Today" changes at midnight UTC, not at local midnight |
| Roles granted only from the CLI | No page or public function can grant a role | An admin can't promote another user from the app |
