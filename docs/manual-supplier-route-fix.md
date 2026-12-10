# Manual Supplier Route form fix

24 November 2026.

The tracking form now labels the routing reason as required and explains why an empty or whitespace reason prevents staging. Supplier options have an explicit empty placeholder and are validated against the current approved result set; suspended/inactive entries are not offered. Company/contact, email, status and catalog counts are displayed when available. Search clears the selection and uses the approved-only query.

The optional `unmatchedForRfq` supplier-list UUID filter supports this form only: a relation `none` query excludes previously matched suppliers across all RFQ pages. It does not alter supplier status or matching rules. Current-page matches and successful local stages are also excluded immediately. Existing transactional duplicate protection remains authoritative for races.

The form prevents concurrent submissions, trims the audit reason, retains input on failures, and shows backend conflict messages inline. Success shows the requested dismissible toast, clears the reason/selection, removes the supplier, and refreshes tracking through the existing query cache. The existing backend still creates `PENDING_ADMIN_REVIEW`; forwarding and notification rules were not changed.

Verification: 152 backend tests passed, including staged/no-notification and concurrent duplicate checks plus two picker-filter regressions. Focused browser results are in `manual-route-browser-tests.log`; build results in `manual-route-frontend-build.log` and `manual-route-backend-build.log`. Both projects passed TypeScript checks and their existing lint scripts. Browser fixtures use synthetic Admin sessions and mocked APIs; no live RFQ mutation or notification was performed.
