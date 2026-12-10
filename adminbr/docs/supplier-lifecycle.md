# Supplier account lifecycle

Apply `npx tsx tools/apply-supplier-lifecycle.ts --apply`, then `npx prisma generate` and restart the API. The migration is additive and idempotent. It does not change existing supplier statuses or erase business records. Baseline events describe current status, not historical actions. The supplier Next.js app also needs its updated Prisma enum and session repository deployed.

Only APPROVED suppliers participate in new matching and forwarding. PAUSED means temporarily unavailable; SUSPENDED means administratively blocked; REMOVED means archived. All three can be approved again. DELETED is terminal through the admin API: retain the profile, catalog, orders and quotes, deny application sessions immediately and disable Supabase password login through an idempotent ban. It does not erase personal data or make an email available for re-registration.

PATCH (or compatibility POST) `/api/v1/admin/suppliers/:id/status` requires expectedCurrentStatus, nextStatus, a reason of 5–2000 characters, and confirmation `DELETE` for DELETED. Status and history commit in one transaction under a supplier row lock. A deleted supplier cannot be reactivated. No authentication call is made inside the transaction.

GET `/api/v1/admin/suppliers/history` and `/api/v1/admin/suppliers/:id/history` accept page, status and search (supplier name/email, admin email, reason); return events, totalCount, page and totalPages, 20 rows per page. Events retain supplier and admin snapshots with timestamps and previous/new statuses. The history table has RLS enabled and is accessible only through the admin-authenticated API, not public Supabase access. It deliberately has no cascading supplier foreign key.

Deleted-account events remain authSyncPending until the Supabase ban succeeds. The API retries every 30 seconds (up to 20 pending events per pass), and POST `/api/v1/admin/suppliers/:id/retry-login-disable` triggers a manual retry. The history UI explicitly shows pending login disablement. The Next.js session guard denies deleted suppliers even while provider synchronization is unavailable. Existing APPROVED-only notification and catalog eligibility checks continue to exclude all inactive statuses.

The supplier application's legacy admin status action cannot delete or reactivate a DELETED account. Use the standalone admin for the full lifecycle and its persistent history.
