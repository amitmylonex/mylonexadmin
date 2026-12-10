import { test } from "node:test";
import assert from "node:assert/strict";
import { changeSupplierLifecycle } from "../src/modules/suppliers/supplier-status.service.js";
import { syncSupplierLogin } from "../src/modules/suppliers/supplier-history.service.js";
import { buildApp } from "../src/app.js";

const actor = { id: "admin", email: "admin@example.invalid", requestId: "request" };
function harness(initial = "APPROVED") {
  let status = initial;
  const events: any[] = [];
  let failHistory = false;
  const tx: any = { $queryRaw: async () => [], supplierProfile: {
    findUnique: async () => ({ id: "supplier", userId: "user", companyName: "Test Mill", status, user: { email: "supplier@example.invalid" } }),
    updateMany: async ({ where, data }: any) => { if (where.status !== status) return { count: 0 }; status = data.status; return { count: 1 }; },
  }, supplierLifecycleEvent: { create: async ({ data }: any) => { if (failHistory) throw new Error("history offline"); events.push(data); } } };
  const client: any = { $transaction: async (fn: any) => { const before = status, length = events.length; try { return await fn(tx); } catch (error) { status = before; events.splice(length); throw error; } } };
  return { client, events, status: () => status, failHistory: () => { failHistory = true; } };
}
for (const target of ["PAUSED", "SUSPENDED", "REMOVED", "DELETED"] as const) {
  test(`lifecycle ${target} records the actor and preserves supplier identity`, async () => {
    const h = harness(); let synced = 0;
    const result = await changeSupplierLifecycle("supplier", { expectedCurrentStatus: "APPROVED", nextStatus: target, reason: "Requested by admin", confirmation: "DELETE" }, actor, h.client,
      async () => { synced++; return { authSyncPending: true }; });
    assert.equal(h.status(), target); assert.equal(h.events.length, 1);
    assert.equal(h.events[0].previousStatus, "APPROVED"); assert.equal(h.events[0].actorEmail, actor.email);
    assert.equal(h.events[0].supplierId, "supplier"); assert.equal(h.events[0].userId, "user");
    assert.equal(synced, target === "DELETED" ? 1 : 0);
    assert.equal(result.authSyncPending, target === "DELETED");
  });
}
test("stale updates, missing deletion confirmation, terminal reactivation and missing reasons are rejected", async () => {
  const cases = [
    { initial: "PAUSED", payload: { expectedCurrentStatus: "APPROVED", nextStatus: "APPROVED", reason: "Restore account" } },
    { initial: "APPROVED", payload: { expectedCurrentStatus: "APPROVED", nextStatus: "DELETED", reason: "Close account" } },
    { initial: "DELETED", payload: { expectedCurrentStatus: "DELETED", nextStatus: "APPROVED", reason: "Restore account" } },
    { initial: "APPROVED", payload: { expectedCurrentStatus: "APPROVED", nextStatus: "PAUSED" } },
    { initial: "APPROVED", payload: { nextStatus: "PAUSED", reason: "Pause account" } },
  ];
  for (const entry of cases) {
    const h = harness(entry.initial);
    await assert.rejects(changeSupplierLifecycle("supplier", entry.payload, actor, h.client));
    assert.equal(h.status(), entry.initial); assert.equal(h.events.length, 0);
  }
});
test("history failure rolls back the status change", async () => {
  const h = harness(); h.failHistory();
  await assert.rejects(changeSupplierLifecycle("supplier", { expectedCurrentStatus: "APPROVED", nextStatus: "PAUSED", reason: "Pause request" }, actor, h.client));
  assert.equal(h.status(), "APPROVED"); assert.equal(h.events.length, 0);
});
test("removed and paused suppliers can be approved again", async () => {
  for (const initial of ["REMOVED", "PAUSED", "SUSPENDED"]) {
    const h = harness(initial);
    await changeSupplierLifecycle("supplier", { expectedCurrentStatus: initial, nextStatus: "APPROVED", reason: "Supplier verified again" }, actor, h.client);
    assert.equal(h.status(), "APPROVED"); assert.equal(h.events[0].previousStatus, initial);
  }
});
test("login disablement is retained after provider failure and clears only after success", async () => {
  let pending = true;
  const client: any = { supplierLifecycleEvent: {
    findMany: async () => pending ? [{ id: "event", userId: "user" }] : [],
    update: async () => { pending = false; }, count: async () => pending ? 1 : 0,
  } };
  assert.equal((await syncSupplierLogin("supplier", client, async () => { throw new Error("provider offline"); })).authSyncPending, true);
  assert.equal((await syncSupplierLogin("supplier", client, async id => { assert.equal(id, "user"); })).authSyncPending, false);
});
test("history and login retry routes reject unauthenticated requests", async () => {
  const app = buildApp(); const id = "11111111-1111-4111-8111-111111111111";
  try { for (const [method, url] of [["GET", "/api/v1/admin/suppliers/history"], ["GET", `/api/v1/admin/suppliers/${id}/history`], ["POST", `/api/v1/admin/suppliers/${id}/retry-login-disable`]] as const) {
    assert.equal((await app.inject({ method, url })).statusCode, 401);
  } } finally { await app.close(); }
});
