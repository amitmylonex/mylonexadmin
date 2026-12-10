import test from "node:test";
import assert from "node:assert/strict";
import { credentialSchema, manageSupplierCredentials } from "../src/modules/suppliers/supplier-credentials.service.js";
import { buildApp } from "../src/app.js";
const userId = "11111111-1111-4111-8111-111111111111";
const actor = { id: "admin", email: "admin@example.invalid" };
const payload = { userId, action: "password", newPassword: "Disposable-password-29", confirmPassword: "Disposable-password-29", confirmed: true };
function fixture() {
  const events: any[] = [];
  const supplier = { id: "supplier", userId, status: "APPROVED", companyName: "Disposable", user: { id: userId, role: "SUPPLIER", email: "test@example.invalid" } };
  const tx = { $queryRaw: async () => [], supplierProfile: { findUnique: async () => supplier }, supplierLifecycleEvent: {
    findFirst: async () => events[0], create: async ({ data }: any) => { const event = { ...data, id: "audit", createdAt: new Date() }; events.push(event); return event; },
    update: async ({ data }: any) => Object.assign(events[0], data),
  } };
  const db: any = { ...tx, $transaction: async (fn: any) => fn(tx) };
  let changes = 0;
  const provider = { verify: async () => {}, change: async () => { changes++; }, send: async () => {} };
  return { db, provider, events, supplier, changes: () => changes };
}
test("password validation requires policy, matching confirmation and explicit consent", () => {
  for (const input of [{ ...payload, newPassword: "short" }, { ...payload, confirmPassword: "different" }, { ...payload, confirmed: false }, { ...payload, newPassword: "x".repeat(129) }, { ...payload, action: "reset-link" }]) assert.equal(credentialSchema.safeParse(input).success, false);
  assert.equal(credentialSchema.safeParse(payload).success, true);
});
test("mapping and role checks prevent touching another account", async () => {
  const f = fixture(); f.supplier.userId = "other";
  await assert.rejects(manageSupplierCredentials("supplier", payload, actor, f.db, f.provider), (e: any) => e.statusCode === 409);
  assert.equal(f.changes(), 0); assert.equal(f.events.length, 0);
  f.supplier.userId = userId; f.supplier.user.role = "ADMIN";
  await assert.rejects(manageSupplierCredentials("supplier", payload, actor, f.db, f.provider));
});
test("successful updates audit only safe metadata and reject repeated requests", async () => {
  const f = fixture();
  const response = await manageSupplierCredentials("supplier", payload, actor, f.db, f.provider);
  assert.equal(f.changes(), 1); assert.equal(f.events[0].action, "CREDENTIAL_SUCCEEDED");
  assert.equal(f.events[0].actorId, actor.id); assert.equal(f.events[0].userId, userId);
  assert.ok(!JSON.stringify([response, f.events]).includes(payload.newPassword));
  await assert.rejects(manageSupplierCredentials("supplier", payload, actor, f.db, f.provider), (e: any) => e.statusCode === 429);
  assert.equal(f.changes(), 1);
});
test("provider failures are audited without leaking provider secrets", async () => {
  const f = fixture(); f.provider.change = async () => { throw new Error("secret-token-and-password"); };
  await assert.rejects(manageSupplierCredentials("supplier", payload, actor, f.db, f.provider), (e: any) => e.statusCode === 502 && !e.message.includes("secret-token"));
  assert.equal(f.events[0].action, "CREDENTIAL_FAILED");
  assert.ok(!JSON.stringify(f.events).includes("secret-token"));
});
test("reset link targets only the mapped supplier email", async () => {
  const f = fixture(); let email = ""; f.provider.send = async (value?: string) => { email = value!; };
  await manageSupplierCredentials("supplier", { userId, action: "reset-link", confirmed: true }, actor, f.db, f.provider);
  assert.equal(email, f.supplier.user.email); assert.equal(f.changes(), 0);
});
test("credential routes reject missing, expired and non-admin sessions", async () => {
  for (const kind of ["missing", "expired", "supplier"]) {
    const app = buildApp({ resolveSession: async () => {
      if (kind === "expired") { const { AdminSessionError } = await import("../src/modules/auth/admin-session.js"); throw new AdminSessionError(401, "Expired session"); }
      return { ...actor, fullName: null, role: "SUPPLIER" };
    } });
    try { for (const method of ["GET", "POST"] as const) {
      const result = await app.inject({ method, url: `/api/v1/admin/suppliers/${userId}/credentials`, headers: kind === "missing" ? {} : { authorization: "Bearer test" }, ...(method === "POST" ? { payload } : {}) });
      assert.equal(result.statusCode, kind === "supplier" ? 403 : 401);
      assert.ok(!result.body.includes(payload.newPassword));
    } } finally { await app.close(); }
  }
});
