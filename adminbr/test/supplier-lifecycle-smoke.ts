// Explicit database verification. All synthetic rows roll back; no Auth calls.
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { prisma } from "../src/database/client.js";
import { changeSupplierLifecycle } from "../src/modules/suppliers/supplier-status.service.js";
const rollback = new Error("LIFECYCLE_SMOKE_ROLLBACK");
const userId = randomUUID(), supplierId = randomUUID();
try {
  try {
    await prisma.$transaction(async tx => {
      await tx.user.create({ data: { id: userId, email: `lifecycle-${userId}@example.invalid`, role: "SUPPLIER",
        supplierProfile: { create: { id: supplierId, companyName: "Synthetic lifecycle test", fulfillmentRegions: [], status: "APPROVED" } } } });
      const client = { $transaction: (fn: (transaction: typeof tx) => unknown) => fn(tx) } as unknown as typeof prisma;
      let current = "APPROVED";
      for (const nextStatus of ["PAUSED", "APPROVED", "SUSPENDED", "APPROVED", "REMOVED", "APPROVED", "DELETED"]) {
        await changeSupplierLifecycle(supplierId, { expectedCurrentStatus: current, nextStatus, confirmation: "DELETE", reason: "Synthetic rollback verification" },
          { id: "smoke-test", email: "test@example.invalid" }, client, async () => ({ authSyncPending: true }));
        current = nextStatus;
      }
      assert.equal(await tx.supplierLifecycleEvent.count({ where: { supplierId } }), 7);
      assert.equal((await tx.supplierProfile.findUniqueOrThrow({ where: { id: supplierId } })).status, "DELETED");
      assert.equal(await tx.user.count({ where: { id: userId } }), 1);
      assert.equal(await tx.supplierLifecycleEvent.count({ where: { supplierId, authSyncPending: true } }), 1);
      throw rollback;
    }, { timeout: 60000 });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal(await prisma.supplierProfile.count({ where: { id: supplierId } }), 0);
  assert.equal(await prisma.supplierLifecycleEvent.count({ where: { supplierId } }), 0);
  console.log("PASS: seven lifecycle transitions and durable history verified; synthetic data rolled back; no supplier logins changed.");
} finally { await prisma.$disconnect(); }
