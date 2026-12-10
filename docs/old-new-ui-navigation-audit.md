# Old and new Admin audit — 24 November 2026

## Scope and evidence

Source: `../mylonex-nextjs` (Next.js, localhost:3000). Destination: `adminfr` (React/Vite, localhost:5173) and `adminbr` (Fastify/Prisma). Reviewed existing migration/parity handoffs and `performance-scalability-audit.md`, then checked current source rather than assuming historical completion reports describe today's code. This report was started before further implementation in this turn.

Both authenticated RFQ queue accessibility trees were inspected. The user's two screenshots establish the reference appearance. Native screen capture returned the foreground Codex window instead of Chrome; therefore full live visual verification of every route is not claimed. Other modules below are source-reviewed. No shared database writes, migrations, notifications or load tests were performed.

## UI and workflow audit (baseline before changes)

| Module | Old source/reference | Current difference and required treatment |
| --- | --- | --- |
| Shell | `app/admin/layout.tsx`, `src/components/admin/AdminSidebar.tsx` | Same 288px desktop sidebar, 1440px content limit and Epilogue family. New extra sticky top header duplicates page identity and shifts content. Restore old shell consistently, retaining accessible mobile drawer. |
| Dashboard | `app/admin/dashboard/page.tsx` | Core metrics correspond; new independent widget endpoints improve partial loading. Buyer card placement/type treatment and added moderation section differ. Retain independently loaded widgets, align layout where fields correspond. |
| Suppliers | `app/admin/suppliers/{page,SupplierTable}.tsx` | Creation, governance, WhatsApp, catalog links present. New server pagination/search must remain. Supplier detail/catalog uses uncached effect fetches and blanks content when returning to tabs. |
| Buyers | `app/admin/buyers`, `src/domains/admin/buyers.ts` | New bounded directory/detail API and IST date filtering present. Directory/filter and detail tab contracts need individual parity fixtures; do not invent account moderation fields. |
| RFQ queue | `app/admin/rfq-approvals/RfqApprovalsTable.tsx`, `src/domains/admin/approvals.ts` | Critical semantic gap: old rows/actions are persisted supplier MATCHES, including supplier-origin requests. New `/rfq-approvals` lists pending BUYER RFQs and recomputes candidates; approval routes ALL candidates. Latest table is only a visual adaptation. The backend already exposes a separate bounded `/rfq-match-approvals` API with guarded single/bulk match decisions; this was unwired in the current frontend. Connect this API for the old-style queue and retain RFQ-level moderation as a separate workflow. Both schemas accept notes. |
| RFQ detail / All RFQs | `app/admin/rfqs`, `src/domains/requests/repo.ts` | Detail/manual matching present. Current route uses `registry.ts` with bounded parent pages, `_count`, one response match and a separate order-existence query. The older `listRfqs` helper expands children but is not the registered list handler; do not attribute that obsolete cost to the active endpoint. Manual supplier pickers are uncached effect requests. |
| Tracking | `app/admin/rfq-tracking`, new `modules/rfqs/tracking` | New summary/detail/filters/evidence implemented. Cached list rendered as loading during background refresh. Nested matches and global summary remain a database cost to profile. |
| Quote queue | `app/admin/quote-approvals`, `src/domains/admin/approvals.ts` | New commercial review dialog and release/rejection contracts are richer than a simple table. Keep guarded original-price snapshots/expiry handling; compare exact terms and images with fixtures before porting cosmetics. |
| Catalog | `app/admin/suppliers/[supplierId]/catalog`, new `features/catalog/original` | Original forms/import components already ported. Preserve dimensional conversions, defaults confirmation and scoped sourceType endpoints. Catalog data fetch on every tab entry bypasses common cache. Heavy importer already lazy and explicit-open. |
| Samples | `app/admin/samples`, new `modules/samples` | Quote/reject drawer, pricing and delivery present. Supplier picker fetches each open/search. Preserve required terms and physical delivery distinction. |
| Orders | `app/admin/accepted-orders`, new `modules/orders` | Old Order Master View and new accepted production/sample workflows require source-aware IDs/statuses. Keep accepted commitments visible when suppliers are suspended. |
| Footer | `src/components/portal/PortalFooter.tsx` | New footer omits old quick navigation; cosmetic gap, not a missing business field. |

## Navigation and fetching audit

1. Sidebar already prevents default normal clicks and calls `history.pushState`; it is not intentionally doing full document reloads. Each route component unmounts on navigation, which resets component-local filters, pagination and detail data.
2. `useAdminList` uses TanStack Query, but maps `loading` to `isFetching`. Several pages conditionally remove their table while a cached result is being refreshed. This creates the appearance of a full reload and temporarily disables controls.
3. Global stale time is only 15 seconds. A revisit after 15 seconds triggers a normal stale query refresh. Use a finite 60-second freshness window, retain existing content during refresh, provide explicit Refresh, and revalidate on reconnect. Do not cache forever or eagerly load all categories.
4. `App.tsx` clears all query data for EVERY Supabase auth event, including same-user sign-in/focus and token refresh. It also passes the changing access token as the access gate identity, remounting protected content on rotation. Clear on user change/sign-out and gate by stable user ID. Server authorization remains checked on every API request.
5. Supplier detail and catalog use local state/effect requests. Use the same URL-keyed query cache as lists, fetch catalog only when active, show background progress without discarding data, and key component identity by supplier ID.
6. `services/admin-api.ts` already invalidates all admin queries after writes. Many callers immediately call reload, sometimes duplicating requests. Keep correctness first; request coalescing must be verified. A later dependency-aware invalidation matrix can narrow this safely (catalog changes affect RFQ candidate eligibility as well as counts).
7. List state resets on route remount. Preserve non-sensitive filters/page state in bounded in-memory query cache, cleared with authentication. Query keys must contain search, page, size, sort and filters. Do not persist business records or credentials in localStorage.
8. Same-category clicks push redundant history entries and remount via a new route object. Treat identical destinations as no-ops; retain explicit Refresh for intentional revalidation.

## Backend structure and scale audit

Keep the current split: React presentation → shared API client → Fastify route validation → module service → repository/transaction → Prisma. Old Next server actions must be adapted through HTTP, not imported into browser code. Existing backend admin authorization, Zod validation, bounded list sizes, stable sorting, row locks and guarded decisions are foundations to preserve.

Current moderation schema already accepts `note` (max 2000) for single/bulk approvals and requires a rejection reason. Frontend must submit those actual parameters. Preview includes `sourceType`, score and RFQ `createdAt`; supplier email is not in the current preview DTO, and should not be fabricated.

Large-data limitations remain: tracking list match fanout, per-RFQ matching scans, deep OFFSET pages, substring search without measured search indexes, and process-local metric caches/rate limits. Registered user count cannot establish capacity. Before scaling replicas, measure p95 latency/query plans/DB pool saturation with representative read-only staging traffic and establish shared rate limits/cache where needed. This audit does not claim load-tested capacity.

## Implementation order and acceptance

1. Inspect and document UI/contracts (this audit). Correct shared shell and supported RFQ note fields without disguising match-vs-RFQ semantics.
2. Fix cache lifecycle, initial/background loading distinction, same-route navigation, and supplier/catalog caching. Preserve bounded page/filter state. Verify request counts with synthetic browser fixtures.
3. Migrate remaining effect-based supplier pickers to shared query cache. Verify cancellation, empty/error behavior, and session isolation.
4. Wire the existing match-level API with tests for match IDs, single/bulk notes and cache reuse, keeping RFQ-level moderation as a separately labeled workflow.
5. Continue module-by-module visual/detail/form parity using authenticated read-only references and synthetic mutation tests. Keep known notification/schema/provider dependencies explicit.

Required checks: frontend typecheck/build; existing RFQ/supplier/buyer/auth browser regressions; request-count tests for first load, fresh revisit, focus, stale revisit, manual refresh, mutation and sign-out. Backend tests/build if backend code changes. Results are appended below after execution.


## Concrete HTTP parameter map

All below use the authenticated `/api/v1/admin` namespace. Pagination defaults/caps are enforced by backend Zod schemas, not just hidden controls.

| Resource | Read parameters | Write contract / identity |
| --- | --- | --- |
| Supplier directory | page (1..100000), pageSize (1..50; default15), status ALL/PENDING/APPROVED/SUSPENDED, search<=200; optional type/city/catalogStatus | Supplier UUID; creation schema validates name/company/email/phone/GST/type; status uses guarded transition and audit reason. |
| Buyer directory/detail | page, pageSize<=50, search<=150, newest/oldest/name-asc/name-desc, from/to valid full IST days; detail tab rfqs/samples/orders/production | Buyer User UUID; no invented buyer-account moderation mutations. |
| Supplier matches | GET `/rfq-match-approvals`: page/pageSize<=50/search/sort | POST `/:matchId/forward` or `/reject`: `{note?}` <=2000. Bulk `/bulk`: unique UUID ids<=50, decision forward/reject, note. IDs are MATCH IDs, not RFQ IDs. |
| Buyer RFQ moderation | GET `/rfq-approvals`: pageSize<=25, pending buyer requests only | POST `/:rfqId/approve`: note; reject: required reason. Bulk: unique RFQ ids<=50, approve/reject, note/reason. |
| All RFQs | page/pageSize<=50/search/sort/status, valid from/to and ordered integer quantityMin/Max | Registry is a read model over all requester roles; detail/manual routing are separate routes. |
| Quote review | bounded pending list | Quote UUID; approve: markupPriceInr positive max 9999999999.99 / two decimals, adminReviewNote<=2000, validUntilDate inclusive IST. Reject: rejectionReason required<=2000. |
| Sample quote | bounded list plus requested/quoted/accepted/rejected/delivered status | Sample UUID; quoteSampleCostInr + quoteCourierCostInr nonnegative exact cents, quoteDeliveryTimeline, quoteRefundPolicy, future quoteValidUntil offset timestamp, optional supplier UUID/internal notes. Reject reason required<=1000. Delivery requires courier name/tracking. |
| Accepted orders | kind production/sampling plus common list parameters; legacy orders separate | Kind-specific identity and delivered action; never substitute a generic Order ID for a response/sample ID. |
| Catalog | Supplier UUID plus page/pageSize; collections/fabrics/woven/capabilities have explicit source kinds | Existing scoped manage endpoints; original frontend request adapter maps legacy form names/methods to new endpoints. Do not infer absent DB fields from labels. |

## Implemented after audit

- Restored original shared content spacing and removed extra desktop management header; retained accessible mobile drawer.
- Added old-style supplier-match queue using EXISTING backend match endpoints, with per-row/bulk notes and actual requester/supplier/source/score/created fields. Kept pending buyer RFQ moderation separately labeled. No backend route/schema changes or shared writes.
- 60-second freshness and 10-minute inactive cache lifetime; fresh revisits reuse results, stale revisits refresh in background, explicit Refresh refetches, window focus does not refetch. These are bounded in-memory freshness rules, not a live-update guarantee.
- Corrected auth cache clearing to user changes/sign-out, stable user identity for access gate, deduplicated access verification query. API still authorizes every server request.
- Preserved common list state and directory/registry date/size filters in session memory. Same-destination sidebar clicks no longer add history entries.
- Cached supplier profile and catalog independently; catalog fetch enabled only on catalog view, with explicit overview return. Shared cached approved-supplier picker for manual routing and sample quote flows.
- Initial loading and background refreshing now differ; shared list refresh failures retain cached records and show a retry message.

## Remaining boundaries

Full pixel parity across every module, production load capacity, cross-browser-tab shared business caching and provider delivery have not been established. Each browser document keeps its own query cache; focus on an already-open document preserves it. A genuinely new tab or hard refresh fetches its own authorized data. No Redis, websocket or offline persistence was added. Tracking list nested fanout and per-RFQ matching scans still require representative staging profiling. Server-side metric caches can briefly return cached aggregates even after frontend invalidation. The old match-forward API reports external delivery is not enabled; the UI displays that result and does not claim notifications were sent.

## UI verification

Inspected the synthetic desktop queue screenshot against the supplied old reference: original sidebar, top-aligned page identity, review note bar, and RFQ/requester/requirement/supplier/source/score/created/decision columns are restored. Added two clearly labeled workflows instead of substituting RFQ approval for supplier-match forwarding. Table overflow is contained on mobile. Screenshots: `adminfr/docs/screenshots/rfq-match-approval.png` and `rfq-match-approval-mobile.png`. This is RFQ/shell verification, not a claim of live visual comparison for every module.

## Navigation verification

Synthetic browser checks prove: one initial document load while changing sidebar categories; no extra buyer GET on a fresh revisit; retained search; same-category clicks do not increase history length; explicit Refresh fetches again; a revisit after 61 seconds issues one background request while keeping the table; browser focus and same-user auth events retain cache; account switch re-verifies and fetches new data; failed refresh keeps rows with Retry; supplier overview/catalog each fetch once during tab revisits. Match forwarding triggers exactly one list refresh after the write. Keyboard workflow tabs and mobile containment are covered.

## Final checks

| Check | Result |
| --- | --- |
| Frontend production build (includes TypeScript) | Passed. Existing Zod/Rollup pure-comment warnings only. |
| Backend TypeScript | Passed. |
| Backend unit/route suite | 139 passed, 0 failed after correcting the compression test fixture's plugin registration order. No backend runtime change. |
| Browser suites | 53 distinct tests passed across focused runs: auth/shell, navigation/cache, buyers, suppliers, RFQ lifecycle, match approval, buyer RFQ moderation, samples/orders, catalog/import and quote commercial review. |

The first expanded browser run exposed an older catalog test expecting the importer before the existing explicit-open action. Updated that test to assert it is absent initially, open it, then verify its header precedes quick-add. Other intermediate failures were test locator ambiguity between background/update status messages and a missing catalog-overview return control; the control and focused assertions are now corrected. Final reruns passed; failures were not suppressed or skipped.

Backend compression fixture diagnosis: the test added a synchronous root route before the registered compression plugin installed its `onRoute` hook. Registering that test route as a plugin, like the real API module routes, exercises compression correctly. The focused six performance tests and full 139-test backend suite then passed.

Build and backend test transcripts are preserved in `docs/frontend-build-output.log`, `docs/backend-audit-test-output.log` and `docs/backend-performance-test-output.log`. Browser screenshots are generated under the ignored frontend screenshot directory. No live supplier/RFQ/order decision was submitted.
