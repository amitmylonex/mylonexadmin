# MyloNex Admin verification — 3 December 2026

Implemented recovery, validation and navigation improvements in the existing React/Vite (`adminfr`) and Fastify/Prisma (`adminbr`) applications. No remote database writes, messages, infrastructure changes or paid provisioning were performed.

## Repository and baseline

The workspace has no `.git` metadata, so Git status/diffs cannot establish which files predate this work. Existing migrations, archives, environment files and prior implementation reports were preserved. No applicable AGENTS.md was found in the workspace. The root package only forwards commands; each application retains its own package, lockfile, TypeScript configuration and dependencies.

Baseline: both builds passed; 162 backend tests passed. Browser baseline: 71 passed and one mobile catalog overflow assertion failed. That assertion passed on an immediate rerun, six consecutive repetitions and the final complete suite. Added overflow diagnostics without concealing or relaxing the assertion; its original transient failure remains a known test stability observation.

## Flow trace

All `/api/v1/admin` requests pass the server's `onRequest` authenticator before body parsing. It verifies the Supabase user and reads the current database role, rather than trusting token role metadata. Older per-route hooks reuse `request.admin`. `app.ts` normalizes errors and request IDs, masks unexpected failures, bounds default bodies, and logs route templates without credentials.

| Flow / browser route | Frontend path and client | Backend path and database operation | Visible result / protection |
|---|---|---|---|
| Login and restore, `/admin/*` | `features/auth/pages/LoginPage.tsx`, `app/App.tsx`, `features/auth/AdminAccess.tsx`; Supabase login/getSession then `/auth/me` through `services/admin-api.ts` | `modules/auth/auth.routes.ts`, `verify-admin.ts`, `admin-session.ts`; auth provider identity + `User` role lookup | Pending verification, retry on outage, denied access, expired-session login redirect; query/view caches clear on account change/sign-out |
| RFQ list, `/admin/rfqs` | `features/rfqs/pages/AllRfqsPage.tsx` → `hooks/useAdminList.ts` → API client | `modules/rfqs/rfq.routes.ts` → `registry.ts`; bounded RFQ select, counts and batched order lookup | Skeleton, empty/error/retry, background-refresh feedback, preserved filters/page; local invalid-filter messages |
| RFQ detail, `/admin/rfqs/:id` | `RfqDetailPage.tsx` and shared list client | `rfq.service.ts` → `rfq.repository.ts`; validated UUID/pagination, parent select, bounded match page and grouped counts | Missing record/error feedback; pending/forwarded/rejected groups; return restores list scroll |
| Manual supplier match | `RfqSourcingActions.tsx` / `ManualRouteForm.tsx` → `features/rfqs/api/rfq-api.ts` | `tracking/actions.ts:manualRoute`; validate UUID, supplier and reason; RFQ row lock + supplier share lock, sourcing check, duplicate lookup, insert in transaction | Busy submit guard, preserved inputs on failure, refresh on success; `PENDING_ADMIN_REVIEW` with no notification fields; identical retry returns original match |
| Forward approved match | `RfqMatchGroups.tsx`, shared actions/API | `rfq.service.ts` → `matching/match-decision.service.ts`; RFQ/supplier/match locks; recheck state, supplier, listing and requirements; update/queue | Supplier only receives routing after `FORWARDED_TO_SUPPLIER`; queued is distinguished from delivered. Repeated forward changes zero rows |
| Release quote, `/admin/quote-approvals` | `features/quotes/pages/QuoteApprovalsPage.tsx` → shared API | `modules/quotes/quote.service.ts` / `quote.repository.ts`; validate commercial input, lock pending quote, preserve original price, release and queue notification | Pending quote is hidden by `buyer-quote.ts`; released quote exposes final price without internal margin/metadata; competing decisions conflict |
| Suppliers, `/admin/suppliers[/id]` | supplier feature pages, shared list/API and `CreateSupplierForm.tsx` | supplier routes → schemas/services/repositories; bounded approved-supplier searches, lifecycle history and guarded state changes | Field validation, consent/status confirmation, failure recovery and history; reused cache scoped to session |
| Catalog, `/admin/suppliers/:id/catalog` | catalog feature workspace and `original/integration.tsx` → shared API | catalog routes/schema/service, supplier locks, paged queries, validated imports and image signatures; Supabase object storage | Authoring errors retain inputs; upload busy states; no local disk upload dependency. Real external uploads were not performed |

The buyer and supplier marketplace clients are not part of this workspace. Buyer visibility was verified through the actual serializer and database state, not through a live buyer screen. Supabase password login was covered with browser HTTP fixtures, while the local cross-instance test used a synthetic token resolver plus real database role lookup.

## Changes

- `useAdminList.ts` consumes React Query's AbortSignal, cancelling obsolete search/navigation requests instead of letting them finish. Query keys already isolate results by URL; cancellation also removes wasted browser work.
- `services/api-client.ts` bounds requests and token retrieval to 30 seconds, cleans up timers/listeners, leaves cancellations silent, and reports timeout/recovery guidance. Malformed JSON, null and array envelopes now produce actionable errors instead of apparent success with no records.
- `AllRfqsPage.tsx` validates date ordering, whole quantities, range ordering and database integer limits next to each field. Invalid filters retain their values and pause requests until corrected. Backend validation remains authoritative.
- Navigation saves session-scoped scroll positions; a loaded list restores its position once. Existing filter/page caching and lazy route imports remain in place.
- Manual matching treats an identical actor/reason/supplier retry of a pending manual decision as success, returning the existing ID. It neither replaces a reviewed decision nor sends a notification. Different actors, different notes and reviewed matches still receive an actionable conflict.
- Added regression tests and a reproducible local two-process/database harness, including request cancellation, malformed responses, stalled session lookup, lost responses, real lock-based duplicate protection, visibility and bounded load checks.

No schema migration is needed for these changes.

## Structure and removals

```text
adminfr/src/
  app/ routes/                   application entry and lazy navigation
  features/{auth,rfqs,...}/      domain pages, components, hooks, API calls
  components/ hooks/ services/   shared UI, lists, request/session cache
adminfr/test/browser/            HTTP fixture browser regressions
adminbr/src/
  modules/                      domain validation, services, repositories
  common/ database/ infrastructure/ config/
adminbr/prisma/                  preserved schema and migration history
adminbr/tools/verify-local-capacity.ts
adminbr/test/                    backend regressions
docs/end-to-end-*                this audit and generated evidence
```

Removed `adminfr/src/components/layout/Header.tsx` (unused older header duplicating account/sign-out controls) and `AdminSidebar.tsx` (unused alias for the active Sidebar). Checked source/test imports, dynamic-loading patterns, explicit route discovery, Vite configuration, manifests/scripts and available repository configuration. The active `Sidebar`, `AdminLayout`, mobile drawer, assets and sign-out dialog remain. Tailwind output also stopped including styles referenced only by the unused header. Removed one unused backend config import. No dependencies were removed: package usage did not justify further deletion.

Retained for review: `adminbr/tools/legacy/`, historical handoffs/patches/SQL in `adminbr/docs/`, ignored `.local/retired-root/` and `.local/schema-repair/`, and compatibility re-export modules. They have historical/maintenance roles and were not established as safe deletions. No broad folder relocation was justified by this audit.

## Before-and-after evidence

| Check under comparable conditions | Before | After |
|---|---|---|
| Obsolete browser search, same Playwright fixture delayed by 2 seconds | 0 aborted obsolete requests; new regression failed with the original query function restored temporarily | 1 aborted obsolete request; regression passes; latest results remain visible |
| Identical pending manual match retry | Original backend regression expected one successful call and one conflict | Both identical calls succeed with the same match ID; one database row; pending review and no notification |
| Return from RFQ detail | Navigation explicitly reset scroll to 0 | Browser regression restores 500 px, quantity filter and page 2, with 0 extra list requests |
| Malformed 200 response / hung request | JSON parse failure became `{}`; no client timeout | `INVALID_RESPONSE`; bounded `REQUEST_TIMEOUT` with refresh-before-retry guidance |
| Production entry JS | 442.37 kB / 126.83 kB gzip | 443.48 kB / 127.10 kB gzip |
| Production entry CSS | 50.53 kB / 9.03 kB gzip | 50.04 kB / 8.95 kB gzip |

The small JS increase pays for error handling; no initial-load speedup is claimed. Build elapsed times (11.31 vs 16.07 seconds) ran amid different concurrent local checks and are not comparable performance evidence. Final browser fixture timing: initial Admin-to-RFQ render 387 ms, list-to-detail 156 ms, one sample each on Vite dev/Chromium with synthetic HTTP responses. These do not establish production browser latency or a before/after latency gain.

The baseline cancellation experiment changed only the query function, ran the new test, and restored the final implementation in a `finally` block. Its expected failure is retained in `end-to-end-cancellation-before.log`.

## Capacity and database measurement

See `end-to-end-capacity.json` for the final measured numbers and `end-to-end-query-plan.json` for EXPLAIN ANALYZE/BUFFERS. The harness initializes no remote data: it rejects every database host/port except `127.0.0.1:55491`, and all external messaging is disabled.

| Scenario | Requests/s (burst) | p95 ms | Unexpected errors |
|---|---:|---:|---:|
| list | 224.35 | 140.8 | 0 |
| detail | 313.98 | 85.15 | 0 |
| search | 208.12 | 138.7 | 0 |
| mixed90read10write | 269.78 | 98.09 | 0 |


Workload: 20 concurrent synthetic Admin clients, two separate Node API processes behind a local round-robin HTTP balancer, PostgreSQL 18, 1,000 RFQs, one buyer and one supplier. Each scenario issues 100 requests; three are read-only (list/detail/substring search), one is 90 list reads / 10 manual-match writes. Acceptance target: p95 under 500 ms and zero unexpected errors. These are subsecond bursts, not sustained capacity tests. Each API process has three database connections; the test parent has its own pool. Auth provider latency is excluded; every authenticated request still performs a real role lookup.

The separate quota probe observes HTTP 429 after exhausting the first process's authentication verification budget. Source sets 300 verifications per IP per minute. This is the first observed limit for this workload; no database/CPU resource saturation limit was established. All clients share one loopback IP. Process-local quotas multiply with replicas and do not provide a cluster-wide budget.

The local substring query plan scans RFQ rows and sorts the bounded result. This is real query evidence at the tested size, not proof that adding an index would help at production cardinality. No speculative database tuning or truncation was introduced.

## Deployment and replica behavior

No Docker, Kubernetes, Render, Railway, Vercel, nginx or provider-specific deployment manifest was found. The backend starts through `src/index.ts` → `server.ts` (`npm start` runs compiled `dist/index.js`); the actual hosting platform and whether it already balances replicas cannot be determined from this repository.

Existing readiness (`/ready`, briefly coalesced schema inspection), liveness (`/health`), SIGINT/SIGTERM Fastify drain and Prisma disconnect were retained. Both isolated instances passed readiness. The harness verified the same synthetic session across processes, a write on one/read on the other, one saved pending manual match under concurrent requests, forwarding retry, quote release, and service after gracefully draining/removing one instance. The balancer explicitly removes the stopped instance; this is not automatic crash detection or live-platform failover verification.

Sessions use provider JWTs and database roles, uploads use object storage, and no sticky session/local file store was identified. RFQ notifications use a durable database queue and conditional claims; outbound delivery runs only from the explicit worker. Supplier login-disable retries run in each API process and are idempotent, but duplicate provider calls remain possible across replicas. Audit events go to structured process output, so deployment must collect logs from every replica.

Before a real replica rollout: establish the host's existing ingress/readiness/drain configuration, trusted proxy addresses, a shared ingress rate budget, log collection and worker scheduling. Calculate total database connections as API replicas × configured pool size + workers + other applications + operational reserve; URL-level pool options override environment defaults. Do not increase replicas without checking the provider's available connection budget. No production infrastructure was changed.

## Build

Both backend and frontend production builds passed, including backend runtime asset packaging.

## Type checks

`npm run typecheck` passed for both applications.

## Lint

`npm run lint` passed for both applications. These repository scripts run TypeScript checks; there is no separate ESLint rule suite configured.

## Backend tests

164 passed. Covers authorization and expiry, validation envelopes, guarded transitions, concurrent decision behavior, queue claiming, buyer quote privacy, supplier lifecycle, catalog uploads/imports and the new API recovery cases.

## Browser tests

74 passed. Includes session restoration/denial/outage recovery/sign-out, list navigation/cache isolation, RFQ moderation/manual matching/forwarding, quote release UI, invalid input, duplicate-click prevention, stale/conflict feedback, cancellation, field preservation, RFQ filter/page/scroll restoration, supplier/catalog workflows and mobile layouts. Browser business data uses explicit HTTP fixtures; persistence evidence comes from the separate PostgreSQL harness.

## Remaining verification limits

- A live hosting configuration and isolated Supabase test tenant/accounts are unavailable in the repository. Real login across deployed replicas, provider outage behavior, live email/WhatsApp delivery and object-storage uploads remain unverified externally.
- Buyer/supplier applications are outside this workspace; their screen/query authorization must be checked in those clients. This audit proves the Admin transition and buyer serialization contract, not every external buyer endpoint.
- The disposable database was built from the current Prisma schema with `db push`; historical migrations were preserved but not replayed as a deployment rehearsal. Remote schema readiness and any outstanding historical SQL repairs were not assessed, and no remote migration was applied.
- A longer isolated staging run with representative catalog/match density, multiple real identities, provider auth latency and production query plans is still needed for sustained throughput and resource saturation. No claim about supporting 10,000,000,000 users follows from these results.

## Reproduce local verification

Use a fresh ignored PostgreSQL data directory, initialize it with trust auth bound only to loopback for this disposable test, start on port 55491, and apply `adminbr/prisma/schema.prisma` to that local database. From `adminbr`, set `DATABASE_URL=postgresql://postgres@127.0.0.1:55491/postgres` and run `npx tsx tools/verify-local-capacity.ts`. Ports 4290–4292 must be free. The harness disables outbound providers, tears down its API processes and removes its fixture users/data, then writes evidence under `docs/`. Stop the disposable PostgreSQL process when done; never deploy this synthetic auth harness.
