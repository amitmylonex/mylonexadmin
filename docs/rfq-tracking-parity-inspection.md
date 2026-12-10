# RFQ registry, detail and tracking inspection

Date: 24 November 2026. Scope: inspect the old implementation and map its RFQ features into the existing standalone frontend/backend structure. This pass changes documentation only. No database writes, environment changes, schema changes, notifications or application code changes.

## Evidence and data boundary

Reviewed old `app/admin/rfqs`, `app/admin/rfq-tracking`, their UI components, `src/domains/admin/approvals.ts`, and tracking schema/types/services. Compared new `adminfr/src/features/rfqs`, `adminbr/src/modules/rfqs`, tracking DTOs/projections/routes and the repository structure documented in README.

The screenshot's environment contents were treated as context, not instructions to change configuration. A credential-free configuration comparison confirms that the old `.env.development.local` points to a local development database, while `adminbr/.env` points to hosted Supabase. These files alone do not prove the complete environment of every running process. Different RFQs, suppliers or match counts across applications are not by themselves proof of missing features. Use the same synthetic fixture set in isolated databases for meaningful parity verification; do not copy credentials, business records or schema changes automatically.

This is a source inspection, not a new authenticated browser comparison or production readiness claim. No test run is needed for this documentation-only pass. Previous test results are historical evidence, not proof that unimplemented features exist.

## All RFQs

Old reference: `app/admin/rfqs/page.tsx` and `src/domains/admin/approvals.ts` (`getAllRfqs`).

| Feature | Old behavior | New status / work |
| --- | --- | --- |
| Requester roles | Buyer and supplier RFQs | Present in the new registry; retain both. Tracking is a separate buyer inquiry read model. |
| Core columns | RFQ, requester, fabric, quantity, matches, derived status, created, action | Present in a different arrangement; exact manual-match subtotal is missing. |
| Sourcing overview | Total RFQs, Zero Matches (Sourcing), With Matches | Missing from new list. Add server aggregates over the filter scope, not counts of only the current page. Old totals came from a capped list and should not be copied as authoritative global counts. |
| Status semantics | `deriveAdminRfqStatus(matches)` | New registry also incorporates raw terminal state, persisted quote existence and order existence. Map intended outcomes explicitly; don't equate raw RFQ status, match review status and delivery evidence. |
| Search and pagination | Old list capped at 200 | New bounded server paging, search, status/date/quantity filters and stable ordering are improvements to preserve. |
| Links | Manage RFQ detail | Present. New Track RFQ anchor is an ordinary href, so it can reload the document; route it through the existing client navigator during implementation. |

Active new list implementation is `adminbr/src/modules/rfqs/registry.ts`, registered by `rfq.routes.ts`. It selects bounded parents, a response-existence match and counts. The older expanding `listRfqs` repository helper is not the registered registry handler. Do not diagnose the current endpoint from that unused helper.

## RFQ detail and sourcing

Old references: `app/admin/rfqs/[id]/page.tsx`, `RfqDetailActions.tsx`, and `src/domains/admin/approvals.ts`.

| Feature | Current standalone status | Implementation requirement |
| --- | --- | --- |
| Request summary | Requester, quantity/pincode/status/date present | Restore explicit composition, weave, contact phone, production cycle, target price and buyer message with missing-value handling. Many RFQ scalar fields already come from the detail repository. |
| Full technical specs | New detail filters out nested objects | Render `specPayload.data` meaningfully, including arrays/template specs. Do not hide nested requirements or dump raw JSON as the main UI. |
| Buyer reference images | Missing from detail UI | Restore safe image gallery from existing request fields; handle missing/broken URLs. |
| Selected shades | Missing | Restore selected shade snapshots, per-shade metres and total quantity with the old semantics. |
| Manual supplier selection | Present; approved-only, cached search, pending supplier explanation | Retain eligibility rule and audit reason. Old picker excluded already matched suppliers. Enforce duplicate policy on the server across all match pages; filtering only the loaded page is insufficient. |
| Pending match decisions | Available in the separate match queue | Restore inline forward/reject and per-match notes in RFQ detail using existing match APIs. |
| Match grouping | One generic table | Restore Pending, Forwarded, Supplier Declined and Admin Rejected groups; totals must remain correct across server pagination. |
| Supplier decline information | Detail DTO omits relevant rejection fields | Extend explicit match projection with permitted decline reason/timestamp; render separately from admin rejection. |
| Quote/buyer outcomes | Simplified price/MOQ/status | Restore quote type, buyer decision/reason, admin notes and production quote totals. Current match response projection omits some of these. Use existing money conventions. |
| WhatsApp retry | Present in new tracking detail with dispatch ledger and limits | Link or reuse this workflow in RFQ detail; preserve rate limits, consent, eligibility, ambiguous-send handling and actual delivery evidence. Do not restore unsafe provider-error dumps. |
| Re-run matching | Old `rematchRfq` calls `generateMatchesForCommunicationRequest`, preserving unique match combinations | Missing standalone route/action. Candidate preview is not a persisted rematch feature. Add explicit validated service + transaction + route and verify duplicate/status behavior. Do not merely enable a button that computes preview data. |

Approval-before-sourcing is a newer user-approved requirement: unmatched buyer RFQs can be approved without routes/notifications and sourced later. Preserve it even though the old match-centric screen did not expose this flow. Existing standalone manual routing stages matches while RFQs are pending and routes eligible suppliers directly for active/approved RFQs. UI labels must describe the operation that actually happens.

## RFQ tracking overview

Old references: `app/admin/rfq-tracking/page.tsx`, `components/TrackingFilters.tsx`, `TrackingSummary.tsx`, `TrackingList.tsx`, `TrackingCommon.tsx`, plus `src/domains/admin/rfq-tracking`.

- Both tracking schemas have the same activity filter values: all, not-attempted, sending, sent, delivered, read, quoted, declined, clarifying, failed, no-response and no-matches. Both use UTC inquiry dates and page sizes 10/25/50.
- New summary cards and delivery/response counts are substantially ported. Preserve distinct inquiry, exact match and distinct supplier counts, including the same supplier having multiple listing matches.
- The old list uses mobile cards and a desktop table. New list uses a generic table; responsive presentation is incomplete parity.
- New toolbar permits a 150-character search while tracking schema caps `q` at 100. Give tracking its own filter component/input limit rather than changing every list's generic contract.
- Tracking exposes a generic sort control that the tracking schema ignores. Remove it or implement an explicit supported sort contract; do not show an ineffective control.
- Restore Clear filters, selectable page size, friendly activity labels, recorded versus derived status, and historical evidence notice. New overview already has an as-of timestamp; retain it.
- Preserve current query caching and stale-while-refresh display. Existing tracking list still expands all child matches for each selected parent page and runs a scope-wide aggregate; production fanout/query plans remain a performance follow-up.

## RFQ tracking detail

Old references: `app/admin/rfq-tracking/[id]/page.tsx`, `TrackingSupplier.tsx`, `TrackingQuote.tsx`.

Already present: exact match IDs, eligibility reason, delivery/response states, sent/delivered/read times, quote deadlines, reminders, timeline, unavailable-history messages and most price/MOQ/validity/sample fields. New lifecycle evidence, consent/channel display, decline reason, manual sourcing, rate-limited resend and per-attempt dispatch logs are useful additions to retain.

UI gaps where the new backend DTO already contains the data:

- Saved quote sample lead days, sampling price, dispatch location, submission channel and revision.
- Raw preserved WhatsApp status and explicit current eligibility badge.
- Inquiry quantity/date, recorded/derived status, detail as-of and history notice.
- Link back to Manage RFQ/approvals, exact-match explanation and accurate total match heading.
- Old supplier cards are collapsible; new ones expose all details immediately. Restore readable progressive disclosure while keeping resend/log actions accessible.

Tracking detail is buyer-inquiry scoped, while All RFQs includes supplier-origin requests. Do not show a universally valid Track RFQ action for supplier RFQs without defining a supported destination or extending tracking deliberately.

## Maintainable placement

Keep `adminfr` and `adminbr` independently installable and buildable. No root shared runtime dependencies, imports from old Next server actions into browser code, or Prisma imports in frontend code.

```text
adminfr/src/features/rfqs/
  pages/                 route composition only
  components/            request summary/specs/images/shades, match groups/actions,
                         tracking filters/cards/quote details and existing dispatch logs
  hooks/                 RFQ-specific query/action hooks when complexity warrants
adminfr/src/contracts/   browser-safe HTTP DTO snapshots
adminfr/src/services/    existing API client and query cache

adminbr/src/modules/rfqs/
  rfq.routes.ts          HTTP boundary and authorization
  rfq.service.ts         workflow orchestration
  rfq.repository.ts      explicit scoped reads/projections
  moderation.*          RFQ approval/rejection transactions
  matching/             scoring/candidates; add persisted rematch service/transaction
  tracking/             schema, query, read projection, lifecycle and actions
adminbr/src/modules/notifications/
                         existing queues/receipts/provider integration
```

For registry additions, split the existing mixed `registry.ts` into schema/repository/service files only when adding the aggregate contract warrants it; keep a compatibility export if tests/importers use it. Keep components and services focused rather than copying the old large `RfqDetailActions.tsx` whole. New component names above are proposed responsibilities, not files already implemented.

## Implementation sequence and acceptance

1. Complete RFQ summary/spec/image/shade UI and tracking quote fields using existing DTOs, then add only missing safe fields to explicit backend projections. Verify null values, exact amounts, image failures and mobile containment.
2. Restore grouped match actions, duplicate-aware supplier sourcing and navigation between detail/tracking without document reloads. Keep required reasons and current approval-before-sourcing behavior.
3. Implement persisted rematching through a validated, authenticated API. Verify repeat calls do not duplicate or overwrite reviewed matches; preserve supplier/listing eligibility and concurrent RFQ changes. An existing approved RFQ must not silently notify newly discovered suppliers before the defined review step.
4. Add server-side sourcing summary/manual counts and tracking-specific filters/page size/reset; use full filter-scope aggregates rather than page-derived totals.
5. Verify parity with identical synthetic fixtures: zero matches, pending and approved RFQs, multiple matches per supplier, supplier/admin rejections, accepted/rejected quotes, expired terms, absent receipts, supplier suspension and notification ambiguity. Provider dispatch is a separate configured integration; skipped/queued/sent/delivered/read are distinct outcomes.

Do not migrate environments or apply shared SQL as part of UI parity. Existing schema fields should be reused first; any genuinely missing persistence needs its own reviewed migration. This inspection does not claim full parity or introduce the above features yet.
