# RFQ supplier picker — 24 November 2026

## Cause

Read-only inspection of the configured backend database found one supplier with status PENDING and zero APPROVED suppliers. The supplier API correctly returned `totalCount: 0` for `status=APPROVED`. Both the old marketplace's `listApprovedSuppliersForPicker` and the standalone manual-routing service require approved suppliers. This was an unexplained eligibility state in the form, not evidence of a missing supplier record or a broken SQL query.

## Change

The RFQ detail form now shows loading, search-empty, error/retry and unavailable states. If no approved suppliers are returned, a second bounded, cached query retrieves pending suppliers for explanation only. The form names those suppliers, marks pending options ineligible and links to their existing approval screen through client-side navigation. Approval remains an explicit audited action in the existing status modal. No live supplier status was changed by this work.

Supplier selection resets when searching. Match submission requires a currently returned approved supplier, a nonblank matching reason, and a completed lookup. Refresh suppliers retries the lookup. Approval writes already invalidate admin queries, so returning to the RFQ retrieves the newly approved supplier. Existing shared cache and server eligibility validation remain in place.

Also completed the preceding pending-RFQ visibility regression: requests open first; supplier-match empty state links to RFQ review; unmatched RFQs link directly to manual sourcing. Detail match counts tolerate the absence of optional `_count` in response fixtures.

## Verification

- Frontend TypeScript and production build passed.
- Ten focused RFQ moderation/picker browser tests passed in the final run, including pending-only visibility, approval navigation, synthetic approval followed by retrieval and manual matching, approved search, empty search and failure/retry.
- Thirteen additional supplier-match, tracking and sample browser tests passed in the preceding broader run. Its two failures were rerun successfully after correcting a test button locator and a defensive optional response-field access.
- Live database inspection was read-only and printed aggregate status counts only. All mutation tests used intercepted synthetic APIs. No shared database writes, provider messages, backend route or schema changes were made.
