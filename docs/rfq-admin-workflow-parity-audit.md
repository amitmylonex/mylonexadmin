# RFQ Admin workflow parity audit

24 November 2026. Written before this implementation pass. Legacy source: `../mylonex-nextjs`; target: independently buildable `adminfr` and `adminbr`. Earlier detailed evidence: `rfq-tracking-parity-inspection.md`, `old-new-ui-navigation-audit.md`, and backend phase handoffs. Source inspection, authenticated accessibility observations and supplied screenshots establish the reference; no full live visual parity claim. Old local development and new hosted database configurations differ; use synthetic fixtures for comparisons, not data copying.

| Area | Legacy route/API | Current `adminfr` status | Current `adminbr` status | Missing work | Decision |
|---|---|---|---|---|---|
| All RFQs | `/admin/rfqs`, `approvals.getAllRfqs` | Paged directory and filters; no sourcing totals/manual subtotal | Active `registry.ts` uses bounded projection | Scope aggregates, clear status, client-side tracking links | Preserve server paging; restore sourcing overview |
| RFQ detail | `/admin/rfqs/[id]`, `RfqDetailActions` | Summary and generic match table; nested specs omitted | Detail includes too many request scalars and incomplete match DTO | Structured specs/technical data, buyer message/original requirement/extraction separation, images/shades, grouped decisions | Split focused feature components and safe explicit DTO |
| Matching | `requests/matching`, `approvals.rematchRfq` | No rerun action | Scoring/candidate preview exists, no persisted rerun | Validated rerun transaction, unique tuple dedup, preserve reviewed matches | Add staged rematch; no notifications before forwarding |
| Manual sourcing | `createManualMatchForRfq` | Approved supplier picker, pending explanation | Pending RFQ stages; approved RFQ currently auto-forwards | Consistent review gate | Manual additions always enter pending review; explicit forwarding required |
| Match approval | `forwardRfqMatch`, `rejectRfqMatch`, bulk | Separate queue; no detail inline action | Guarded updateMany but no queue reservation on forward | Transactional forwarding, stable replay, consent-aware queue | Keep existing endpoints; harden shared workflow |
| RFQ approval | RFQ/match review | Supports approve without suppliers | Atomic approval, routing and no-match sourcing supported | Retain user's approval-before-sourcing choice | Preserve; don't equate RFQ approval with delivered notification |
| Communication | Supplier email/WhatsApp services and webhook processing | Tracking/dispatch logs/resend present | Durable queued match/attempt ledger, receipt bridge, idempotent workers | Wire forwards to existing queue, verify provider boundaries | No external sends during tests; no premature sends; provider config required for actual delivery |
| Quotes | `/admin/quote-approvals`, `editAndApproveQuote` | Commercial review dialog already present | Validated atomic release/rejection, original-price/expiry metadata | Complete quote details in tracking/RFQ detail | Reuse existing quote module; do not fork business rules |
| Supplier response | Supplier actions + WhatsApp inbound | Admin reads states | Shared persisted responses/decline/clarification projections | Verify isolation at Admin boundary and preserve legacy supplier ownership | No new supplier write endpoints in Admin; supplier/marketplace continues owning submission |
| Tracking overview | `/admin/rfq-tracking`, tracking domain | KPI/table and UTC filters; generic sort/max length mismatched | SQL aggregate KPIs; nested match fanout on parent pages | Dedicated filters/reset/page size, full counts, responsive rows | Retain evidence definitions, bound browser payloads; flag DB fanout |
| Tracking detail | `/admin/rfq-tracking/[id]` | Lifecycle/resend/timeline; some quote fields absent | Detailed quote DTO includes omitted fields | Complete quote display, as-of/history notice, manage links | Reuse DTO; never infer read from quote |
| Sidebar | Legacy AdminSidebar | Mobile focus trap/overlay/Escape; no collapse; duplicated nav config in App | All Admin namespace routes gated by verified ADMIN | Central definitions, route renderer/layout, collapse/breadcrumbs | Guard navigation at AdminAccess and routes on API; no UI-only authorization |
| Dashboard | `/admin/dashboard` | Implemented | Independent metrics | Keep available | Preserve |
| Suppliers/Buyers | `/admin/suppliers`, `/admin/buyers` and details | Implemented with paging | Validated Admin services | Unrelated UI untouched | Preserve |
| Catalog | `/admin/suppliers/catalog` and supplier authoring | Original forms/import port | Scoped catalog services | Existing advanced parity gaps in historical audit | No parser/import/image extraction changes in this pass |
| Samples/Orders | `/admin/samples`, `/admin/accepted-orders` | Implemented | Guarded quote/delivery services | No requested RFQ migration dependency | Preserve |
| Sign out | `/auth/logout` | Local sign-out and cache clear | Per-request role verification | Retain | Preserve |

## Status and data contracts

RFQ state (`pending`, `approved`, terminal states) is distinct from match state (`PENDING_ADMIN_REVIEW`, `FORWARDED_TO_SUPPLIER`, admin/supplier rejection), notification state and quote approval/buyer decision. RFQ approval without candidates records review metadata but no routing or notifications. Manual/rerun matches must stay pending until an explicit Admin forwarding/approval operation. Forwarding queues eligible consented notifications; QUEUED/SENT/DELIVERED/READ require independent evidence. Decline/clarification and quote submission stay owned by existing supplier/marketplace integration; Admin endpoints remain ADMIN-only.

Keep canonical `/api/v1/admin/...` routes and add compatible aliases only where useful. New rerun: POST `/api/v1/admin/rfqs/:id/matches/re-run`, strict optional note, UUID, open-sourcing guard, bounded candidate selection, RFQ/version lock, duplicate-preserving inserts. No schema migration is required for existing fields.

## Structure

Frontend RFQ feature owns `api`, `types`, `utils`, `hooks`, `components`, `pages`. Pages compose presentation and actions; no database access. Shared layout/navigation/primitives live under `components` and route definitions under `routes`. Quote page remains separate with shared RFQ feature access rather than duplicated pricing.

Backend RFQ entrypoints (`routes`, `controller`, `service`, `repository`, `schemas`, `types`) may delegate to existing compatibility filenames. Matching/tracking/quote/notification adapters remain module-scoped. Existing canonical quote and notification services stay single-source; do not copy them. Every public action validates, authorizes, uses appropriate transactional guards, and records an audit event. Stable bounded list queries, private no-store responses and request IDs remain.

## Verification plan and limits

Test staged manual/rerun matches, duplicate reruns, reviewed-history preservation, forward replay, no notifications pre-forward, suspended supplier protection, RFQ version/terminal conflicts, quote approval/rejection, receipt evidence, ADMIN enforcement, sidebar desktop collapse/mobile focus/escape, request caching and detail formatting. Run both projects' lint/typecheck/build and relevant suites. Existing lint scripts currently mean TypeScript checks, not ESLint.

Do not apply indexes/migrations or change production data. SQL indexes require measured plans; no capacity claim without staging load testing. Old supplier submission and buyer-facing code are outside these two Admin projects, so verify shared persisted contracts and retain those boundaries; do not claim external provider or marketplace browser end-to-end testing from synthetic Admin tests.

Implementation results and remaining boundaries will be recorded in `rfq-admin-workflow-implementation-report.md` after checks.
