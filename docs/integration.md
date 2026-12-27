# n8n integration reference

LendLoop and n8n call each other in two directions:

- **Convex to n8n.** Convex POSTs a loan event to the n8n request-notification webhook whenever a loan is created or changes status.
- **n8n to Convex.** The daily overdue-reminder workflow asks Convex for overdue loans and writes each reminder's outcome back.

Both directions sign every request with HMAC-SHA256. Each direction has its own secret, so a leaked n8n-side secret can't forge events to n8n and the reverse. The code is in `convex/notifications.ts`, `convex/http.ts`, `convex/integration.ts` and `convex/lib/hmac.ts`.

## Environment variables

| Variable | Set in | Used by | Value |
| --- | --- | --- | --- |
| `N8N_WEBHOOK_URL` | Convex env | Convex, outbound | `http://n8n:5678/webhook/lendloop-request` (compose network) |
| `CONVEX_TO_N8N_SECRET` | Convex env and Docker `.env` | Convex signs, n8n verifies | `openssl rand -hex 32` |
| `N8N_TO_CONVEX_SECRET` | Convex env and Docker `.env` | n8n signs, Convex verifies | `openssl rand -hex 32` |
| `CONVEX_HTTP_URL` | Docker `.env` (optional) | n8n, outbound | Defaults to `http://backend:3211` |

`docker-compose.yml` passes both secrets and `CONVEX_HTTP_URL` into the n8n container. n8n Code nodes read them as `$env.CONVEX_TO_N8N_SECRET`, `$env.N8N_TO_CONVEX_SECRET` and `$env.CONVEX_HTTP_URL`, and can `require('crypto')`. The two secrets in Convex env must equal the ones in `.env`.

Convex declares all of its variables in `convex/convex.config.ts`, so `npx convex dev` refuses to push while one is unset.

## Signing

Both directions sign the same way.

| Header | Value |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-LendLoop-Timestamp` | Unix time in whole seconds, as a decimal string, for example `1797157600` |
| `X-LendLoop-Signature` | Lowercase hex HMAC-SHA256 of the signed string, 64 characters |

The signed string is the timestamp, a period, and the raw request body:

```
${timestamp}.${rawBody}
```

`rawBody` is the exact body string sent on the wire. Sign the string you send. Don't sign an object and let an HTTP library serialize it again, because a change in key order or whitespace breaks the signature.

The receiver rejects the request with `401 {"error":"unauthorized"}` when:

- either header is missing,
- the timestamp is not a whole number of seconds,
- the timestamp is more than 300 seconds away from the receiver's clock, in either direction, or
- the signature does not match. Convex compares in constant time and accepts upper- or lowercase hex.

The receiver checks the signature before it parses the body. The timestamp is part of the signed string, so an attacker can't replay an old body with a fresh timestamp.

## Convex to n8n: loan events

Convex sends one POST to `N8N_WEBHOOK_URL` for each loan event, signed with `CONVEX_TO_N8N_SECRET`.

### When an event is sent

| Loan change | `event` | Recipient |
| --- | --- | --- |
| A borrower requests a tool | `loan.requested` | Lender |
| The lender approves | `loan.approved` | Borrower |
| The lender declines | `loan.declined` | Borrower |
| LendLoop declines a request because the lender approved an overlapping one, or the tool was removed | `loan.declined` | Borrower |
| The borrower cancels | `loan.cancelled` | Lender |
| The borrower marks the loan returned | `loan.returned` | Lender |
| The lender marks the loan returned | `loan.returned` | Borrower |

The recipient is always the party who did not make the change.

### Payload

```json
{
  "event": "loan.requested",
  "loanId": "j97562s76vwamczpzpze44rb658m1rrz",
  "toolName": "Hedge trimmer",
  "startDate": "2026-12-21",
  "endDate": "2026-12-22",
  "recipient": { "name": "Alice Moreau", "email": "alice@example.com" },
  "idempotencyKey": "j97562s76vwamczpzpze44rb658m1rrz:pending"
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `event` | string | One of `loan.requested`, `loan.approved`, `loan.declined`, `loan.cancelled`, `loan.returned` |
| `loanId` | string | Convex loan id |
| `toolName` | string | The tool's name when the request was made |
| `startDate`, `endDate` | string | Calendar days, `YYYY-MM-DD`, both inclusive |
| `recipient.name`, `recipient.email` | string | The person to notify. The only personal data in the payload |
| `idempotencyKey` | string | `<loanId>:<status>`, where status is `pending`, `approved`, `declined`, `cancelled` or `returned`. Unique per event, because a loan enters each status at most once |

The payload has no other fields. Descriptions, owner details and the other party's contact details are never sent.

### What the webhook must answer

| n8n answers | Convex records | Convex retries |
| --- | --- | --- |
| Any 2xx | `sent` | No |
| 401 or 403 (bad signature), 400, 422, other 4xx | `failed`, `detail` such as `http_401` | No. Sending the same request again gets the same answer |
| 404 (the workflow is inactive), 408, 429, any 5xx | `failed` | Yes |
| No answer within 10 seconds, or a network error | `failed`, `detail` `timeout` or `network_error` | Yes |
| A redirect | `failed` | No. Convex does not follow redirects, so the signed payload can't reach a URL nobody configured |
| Nothing, because `CONVEX_TO_N8N_SECRET` is empty | `failed`, `detail` `signing_failed` | No. Nothing is sent unsigned |

To make `sent` mean that the notification really went out, set the Webhook node to respond when the last node finishes, or end the workflow with a **Respond to Webhook** node. If the signature check fails, answer 401.

### Retries

Convex makes at most 5 attempts per event. The waits between attempts are 15, 30, 60 and 120 seconds. Each attempt updates the same `automationEvents` row (found by `idempotencyKey`), with `attempt` set to the attempt number, so a retry never adds a row. After the last failed attempt, the row stays `failed` and Convex logs the loan id and the reason. The loan change never waits for n8n and never fails because of it. Convex queues the notification in the same transaction as the change and sends it after the transaction commits.

Delivery is at least once. If n8n sends the email and its 2xx answer is lost, Convex sends the event again. To drop such a duplicate, the workflow can remember each `idempotencyKey` it has handled. Once Convex has recorded `sent` for a key, it never sends that key again.

### Verify the signature in an n8n Code node

Put a Code node ("Run Once for All Items") directly after the Webhook node:

```js
const crypto = require('crypto');

const { headers, body } = $input.first().json;
const timestamp = headers['x-lendloop-timestamp'] ?? '';
const signature = String(headers['x-lendloop-signature'] ?? '').toLowerCase();

// Convex sends JSON.stringify(payload), and every value is a string or an object,
// so serializing the parsed body again gives back the exact bytes that were signed.
const rawBody = JSON.stringify(body);
const expected = crypto
  .createHmac('sha256', $env.CONVEX_TO_N8N_SECRET)
  .update(`${timestamp}.${rawBody}`)
  .digest('hex');

const fresh = /^\d+$/.test(timestamp) && Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300;
const valid =
  fresh &&
  signature.length === expected.length &&
  crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));

if (!valid) {
  throw new Error('Rejected a request with an invalid LendLoop signature');
}
return [{ json: body }];
```

Throwing stops the run and triggers the error workflow. To answer 401 instead, return `{ valid }` and branch to a **Respond to Webhook** node with response code 401.

## n8n to Convex: HTTP endpoints

Base URL: `CONVEX_HTTP_URL` (`http://backend:3211` inside the compose network, `http://127.0.0.1:3211` from the host). Sign every request with `N8N_TO_CONVEX_SECRET`.

Every endpoint accepts only `POST`, reads a body of at most 16 KB (counted in bytes), and rejects unknown fields.

| Status | Body | Meaning |
| --- | --- | --- |
| 401 | `{"error":"unauthorized"}` | Missing, stale or wrong signature, or `N8N_TO_CONVEX_SECRET` is empty on Convex |
| 400 | `{"error":"invalid_json"}` | The body is not JSON |
| 400 | `{"error":"invalid_body","issues":[{"path":"asOf","message":"..."}]}` | The body does not match the schema |
| 413 | `{"error":"payload_too_large"}` | The body is over 16 KB |

### POST /n8n/overdue-loans

Returns the approved loans whose `endDate` is before `asOf`, leaving out loans that already have a `sent` reminder for that `asOf`.

Request body:

```json
{ "asOf": "2026-12-13" }
```

| Field | Required | Notes |
| --- | --- | --- |
| `asOf` | No | `YYYY-MM-DD`. Defaults to today in UTC. Must not be later than tomorrow (UTC), so the endpoint can't list loans that are not overdue yet. An empty body or `{}` uses the default |

Response `200`:

```json
{
  "asOf": "2026-12-13",
  "loans": [
    {
      "loanId": "j978x34m4w36vwj91a1c70wp398m0xgw",
      "toolName": "Socket set",
      "endDate": "2026-12-10",
      "daysOverdue": 3,
      "borrower": { "name": "Bob Okafor", "email": "bob@example.com" },
      "idempotencyKey": "overdue:j978x34m4w36vwj91a1c70wp398m0xgw:2026-12-13"
    }
  ]
}
```

Use the returned `asOf` and `idempotencyKey` as they are. The key is `overdue:<loanId>:<asOf>`, so each loan gets at most one reminder per day. A loan whose reminder failed is returned again on the next call for the same day. One call returns at most 200 loans. Loans already reminded for `asOf` are skipped before that limit, so a call made after the write-backs returns the next batch.

### POST /n8n/automation-events

Records the outcome of a reminder. Repeating a request with the same `idempotencyKey` never creates a second record.

Request body:

```json
{
  "loanId": "j978x34m4w36vwj91a1c70wp398m0xgw",
  "kind": "overdue_reminder",
  "status": "sent",
  "idempotencyKey": "overdue:j978x34m4w36vwj91a1c70wp398m0xgw:2026-12-13",
  "detail": "smtp_timeout"
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `loanId` | Yes | From the overdue response |
| `kind` | Yes | Always `overdue_reminder`. Convex records its own notification outcomes |
| `status` | Yes | `sent` or `failed` |
| `idempotencyKey` | Yes | `overdue:<loanId>:<YYYY-MM-DD>` for the `loanId` in the same body. Copy it from the overdue response |
| `detail` | No | At most 200 characters. A short failure code. Never put names, emails or message text here |

| Status | Body | Meaning |
| --- | --- | --- |
| 201 | `{"created":true,"id":"..."}` | First record for this key |
| 200 | `{"created":false,"id":"..."}` | The key already has a record. Nothing new was created |
| 400 | `{"error":"invalid_body", ...}` | A field is missing or unknown, or the key is not this loan's overdue key |
| 404 | `{"error":"unknown_loan"}` | No loan with this id |

A repeat updates a `failed` record with the new `status` and `detail`, so `sent` clears the failure. Nothing turns a `sent` record back into `failed`. The app shows the latest outcome on the loan, for example "Reminder sent 2 days ago".

### Sign a request in an n8n Code node

```js
const crypto = require('crypto');

const body = JSON.stringify({ asOf: $now.toUTC().toFormat('yyyy-MM-dd') });
const timestamp = Math.floor(Date.now() / 1000).toString();
const signature = crypto
  .createHmac('sha256', $env.N8N_TO_CONVEX_SECRET)
  .update(`${timestamp}.${body}`)
  .digest('hex');

return [{ json: { body, timestamp, signature } }];
```

In the HTTP Request node that follows:

- **Method** `POST`, **URL** `{{ $env.CONVEX_HTTP_URL }}/n8n/overdue-loans`.
- **Headers** `X-LendLoop-Timestamp: {{ $json.timestamp }}` and `X-LendLoop-Signature: {{ $json.signature }}`.
- **Body** content type **Raw**, `application/json`, value `{{ $json.body }}`. A JSON body option would serialize the body again and could break the signature.
- **Retry On Fail** on. A retry resends the same signature, which Convex accepts for 300 seconds, so keep the total retry time under 5 minutes.

Sign each write-back the same way, with its own body and a fresh timestamp.

## Test from the host

Seed demo data (one loan is overdue), then call an endpoint with a signed request:

```bash
npx convex run seed:run

SECRET=$(grep '^N8N_TO_CONVEX_SECRET=' .env | cut -d= -f2)
BODY='{}'
TS=$(date +%s)
SIG=$(printf '%s' "$TS.$BODY" | openssl dgst -sha256 -hmac "$SECRET" | awk '{print $2}')
curl -s -X POST http://127.0.0.1:3211/n8n/overdue-loans \
  -H 'Content-Type: application/json' \
  -H "X-LendLoop-Timestamp: $TS" \
  -H "X-LendLoop-Signature: $SIG" \
  -d "$BODY"
```

To trigger a real loan event without Clerk, call a public mutation as a seed user. `tools:list` returns the tool ids:

```bash
BOB='{"subject":"bob","issuer":"https://seed.lendloop.local","tokenIdentifier":"https://seed.lendloop.local|bob","name":"Bob Okafor","email":"bob@example.com"}'
npx convex run --identity "$BOB" tools:list '{"category":"garden"}'
npx convex run --identity "$BOB" loans:request '{"toolId":"<id>","startDate":"2026-12-21","endDate":"2026-12-22"}'
npx convex data automationEvents
```

The seed users are `alice`, `bob` and `carol`, each with `tokenIdentifier` `https://seed.lendloop.local|<name>` and email `<name>@example.com`. Alice owns the drill and the hedge trimmer.
