# Supplier password management

## Authentication found

- `adminfr`: Supabase browser session; existing `apiRequest` attaches the bearer token, clears cached data and redirects on expired Admin sessions.
- `adminbr`: Supabase verifies the bearer identity; the database `User.role` must be `ADMIN`. The global admin namespace guard and route-level `requireAdminAuth` protect both credential endpoints.
- `SupplierProfile.userId` is unique and references `User.id`, which is the Supabase Auth UUID. The current schema supports exactly one login per supplier. The credentials API returns a users array and the UI renders actions per selected user; backend mutations verify supplier ownership, SUPPLIER role, and provider UUID/email correspondence.
- Admin account creation uses `supplier-create.service.ts`: create confirmed Supabase identity with provided password or generated random password, then create the SUPPLIER User and pending profile. Failed profile creation compensates by removing the new Auth identity. Optional password setup mail uses Supabase recovery token hashes and Postmark.
- The checked sibling `Mylonex/mylonex_fr` and `Mylonex/mylonex_br` currently implement the buyer portal, including buyer signup and current-password reauthentication. Their 12-character profile-change policy is separate from the admin supplier provisioning policy (8–128). Supplier recovery is in sibling `mylonex-nextjs`; its `/auth/confirm` recovery handler redirects to `/auth/reset-password`. This implementation reuses the admin supplier policy and provisioning recovery delivery path.

## Implemented flow

`GET /api/v1/admin/suppliers/:id/credentials` returns mapped login users and whether reset email delivery is configured. `POST` accepts the selected `userId`, `action` (`password` or `reset-link`) and explicit `confirmed: true`. Password changes also require matching `newPassword` and `confirmPassword`.

The UI provides per-field show/hide controls, validation, explicit account/action confirmation and an immediate submission lock. Passwords are held only in dialog memory, cleared on completion, failure or close, and never read from the provider or database.

Backend password updates use `supabase.auth.admin.updateUserById`, exclusively with the backend secret key. Reset mail uses the existing `supplierProvisioner().sendPasswordSetup` implementation. No recovery token, password or provider response is returned to the browser or recorded in application history.

Before a provider operation, a transaction locks the supplier row, checks mapping and account status, and writes a durable `SupplierLifecycleEvent` with actor, supplier/user, timestamp, request ID, action and reason. A persisted 60-second account cooldown prevents repeated requests across server instances. Outcome becomes `CREDENTIAL_SUCCEEDED` or `CREDENTIAL_FAILED` (failure reason explicitly includes unconfirmed outcomes). Pending events survive process failure and prevent unsafe retries. Provider calls run outside database transactions. Existing history displays credential outcomes.

## Verification performed

- Backend full suite: **170 passed**, including six credential tests for policy/confirmation, account mapping and role, duplicate prevention, safe failure auditing, reset recipient selection and unauthenticated/expired/non-admin route rejection.
- Supplier browser suite: **7 passed**, including new-password visibility, mismatch validation, confirmation gating, duplicate click handling, clearing fields and reset-link submission. Browser HTTP responses are synthetic; no real reset emails were sent.
- Backend build and frontend production build passed. Backend typecheck passed. After the final shared-schema reuse/history-label changes, backend build, six credential tests and frontend build passed again. Existing Fastify deprecation and Rollup annotation warnings remain.
- Explicit live disposable supplier smoke passed: old password initially authenticated; admin password change succeeded; new password authenticated; old password failed; previous refresh token failed; durable audit and API response contained none of the test passwords or session tokens. Disposable database profile/User/history and Auth identity were removed afterward. No real supplier password was changed and no mail API was called.
- Rerun live verification from `adminbr` with `npx tsx test/supplier-credentials-smoke.ts`. It creates only a generated `example.invalid` identity and removes its own generated IDs. It requires configured Supabase and database connectivity.

## Limitations and operations

- Supabase password update revokes refresh sessions (verified live). Already-issued access JWTs may remain valid until expiry. The existing SDK admin sign-out API requires a user JWT; there is no existing independent UUID-based sign-out utility. We rely on the supported password update's revocation rather than collecting supplier tokens.
- Reset-email delivery was deliberately not tested against real mail. It requires the existing Postmark configuration, Supabase backend key and an `APP_BASE_URL` pointing to the supplier application with the recovery handler. The button is shown only when those delivery settings are present.
- If the process crashes during a provider operation, or the final audit update fails, the durable event remains pending. Support must reconcile the provider outcome before resolving that event; automatic retries intentionally do not repeat an uncertain credential operation.
- The schema currently permits one supplier login. Supporting multiple logins requires an actual supplier membership model; this implementation does not infer membership from email or company name.
- No database migration is required; existing supplier lifecycle history is reused.

## Changed source files

- `adminbr/src/modules/suppliers/supplier-credentials.service.ts` (new)
- `adminbr/src/modules/suppliers/supplier.routes.ts`
- `adminbr/test/supplier-credentials.test.ts` (new)
- `adminbr/test/supplier-credentials-smoke.ts` (new)
- `adminfr/src/features/suppliers/SupplierCredentials.tsx` (new)
- `adminfr/src/features/suppliers/pages/SupplierDetailPage.tsx`
- `adminfr/src/components/SupplierHistory.tsx`
- `adminfr/test/browser/suppliers.spec.ts`
- `docs/supplier-password-management.md` (this report)

Builds also regenerated local `adminbr/dist` and `adminfr/dist` outputs; browser tests generated their normal screenshots/results.

Provider references: [server-only admin password updates](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid), [session behavior](https://supabase.com/docs/guides/auth/sessions).
