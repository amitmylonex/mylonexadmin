# RFQ Admin workflow implementation report

24 November 2026. Supersedes earlier statements that persisted re-matching is unavailable. Reference: [parity audit](rfq-admin-workflow-parity-audit.md). Projects remain independently installable and buildable; no schema migration, environment copying, production data mutation, or outbound message was performed.

## Implemented

- Central Admin navigation, extracted route renderer/layout, desktop collapse, mobile drawer and breadcrumbs. Existing focus trapping, Escape, session verification and sign-out cache clearing are retained.
- RFQ detail is composed from feature components: structured request values, separate buyer message/specs/technical data, images and shades when retained, original text when available, and collapsible Admin extraction notes. Placeholder values are suppressed; quantities and IST dates are formatted.
- Manual matches and persisted automatic re-matching enter pending Admin review, including on an approved RFQ. Re-matching preserves existing decisions/quotes, uses unique-tuple duplicate protection, request version/transaction guards and current supplier/listing checks. No notification is queued by either operation.
- Pending, forwarded, supplier-declined and Admin-rejected match groups have all-page totals and paged rows. Explicit forwarding rechecks supplier, listing and RFQ eligibility atomically, records review metadata and queues consent-eligible WhatsApp delivery. Replayed decisions do not queue again.
- RFQ approval without supplier matches remains supported. This records approval and leaves sourcing pending; it does not invent a dispatch event.
- All RFQs has filter-scoped sourcing totals and direct tracking links. Tracking has dedicated search/status/date/page-size/reset controls, bounded date ranges, responsive cards, aggregate KPIs, independent lifecycle evidence and fuller quotation details.
- Catalog form reads now share the existing query cache with supplier overview data. Fresh tab revisits reuse requests; stale data refreshes in the background. Writes invalidate private in-memory Admin queries.
- Admin authorization explicitly rejects non-ADMIN identities even through an injected session resolver. HTTP responses retain private-cache protection and request IDs.

## API and module contracts

New: `POST /api/v1/admin/rfqs/:id/matches/re-run`, strict `{note?: string}` (maximum 2,000 characters). Returns created/candidate/total match counts, `queuedCount: 0` and an explanation. Invalid UUID/body is rejected; changed/closed/accepted sourcing returns a conflict.

Existing manual-match and match-forward endpoints remain canonical. Manual creation now always stages review. Match forwarding/rejection use the shared transactional decision service; no frontend database writes exist. RFQ module entrypoints delegate to canonical quote and notification services rather than duplicating their pricing or receipt rules.

`npm run worker:rfq` in `adminbr` is an explicit one-shot worker, disabled unless `RFQ_NOTIFICATION_WORKER_ENABLED=true`. WhatsApp additionally requires `WHATSAPP_ENABLED=true`, access token, phone-number ID and approved template configuration. Flow templates require the existing app secret and button index. The adapter preserves legacy payload/token rules, uses a finite network timeout and correlates dispatch attempts with receipts. Ambiguous attempts are not automatically retried. Existing signed receipt integration and resend guards remain required. Buyer quote email can be drained when Postmark is configured and enabled. The API does not start this worker implicitly.

## Verification

- Backend: 150 automated tests passed, including re-match deduplication, changed/inactive sources, review gating, forward replay, role isolation, quote/receipt lifecycle and mocked provider adapter checks.
- Frontend: all 61 browser tests passed on the stable final run (`rfq-workflow-browser-tests.log`); all six navigation regression tests also passed separately (`rfq-navigation-tests.log`). An earlier run was disrupted by live source edits during an importer test; the stable rerun passed that test.
- Both projects: typecheck, lint (currently TypeScript checks), and production build logs are retained alongside this report.
- Browser tests seed synthetic Admin sessions and intercept API/provider calls. They exercise real React navigation, desktop/mobile interaction, data presentation and request counts. They do not prove live authentication/provider delivery or persistence across the old supplier/buyer applications.
- Screenshot fixtures are under `adminfr/docs/screenshots/`. Compare identical fixture/data states; the old and new running apps use different databases, so different RFQ/supplier counts are not evidence of a UI defect.

## Remaining boundaries and legacy gaps

1. Supplier RFQ email delivery from the legacy forwarder is not migrated. WhatsApp and buyer quote email adapters require deployment configuration and a scheduled worker; live delivery/receipt reconciliation was not exercised.
2. Supplier quote/decline/clarification submission and buyer acceptance remain owned by the existing marketplace/WhatsApp application. Admin consumes their persisted contracts; this change adds no replacement supplier/buyer write routes. Cross-application authenticated end-to-end testing remains outstanding.
3. Tracking parent pagination and KPI SQL aggregation are server-side, but the current parent-page projection loads each page's match fanout. It is not an N+1 loop; nevertheless very large match cardinality still needs query-plan/load measurement and potentially an aggregate row projection. No speculative indexes or large-scale capacity claim is made.
4. Existing advanced catalog gaps (semantic unit/range import, richer capability colour/linkage controls and private signed image reads) are outside this RFQ pass. Historical catalog audits require separate reconciliation against subsequent catalog changes; they are not silently marked complete.
5. General durable audit/import-job history and deletion-request management were not added. Existing domain actor/timestamps and structured audit events are retained.
6. Full authenticated old/new live visual comparison remains limited by browser automation access. Synthetic desktop/mobile regression coverage is available; no claim of complete production readiness is made.
