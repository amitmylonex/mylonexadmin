ALTER TYPE "SupplierStatus" ADD VALUE IF NOT EXISTS 'PAUSED';
ALTER TYPE "SupplierStatus" ADD VALUE IF NOT EXISTS 'REMOVED';
ALTER TYPE "SupplierStatus" ADD VALUE IF NOT EXISTS 'DELETED';

CREATE TABLE IF NOT EXISTS "SupplierLifecycleEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "supplierId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "companyName" TEXT NOT NULL,
  "supplierEmail" TEXT NOT NULL,
  "actorId" TEXT,
  "actorEmail" TEXT NOT NULL,
  "previousStatus" TEXT,
  "nextStatus" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "requestId" TEXT,
  "authSyncPending" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SupplierLifecycleEvent_supplierId_createdAt_id_idx" ON "SupplierLifecycleEvent" ("supplierId", "createdAt" DESC, "id");
CREATE INDEX IF NOT EXISTS "SupplierLifecycleEvent_createdAt_id_idx" ON "SupplierLifecycleEvent" ("createdAt" DESC, "id");
CREATE INDEX IF NOT EXISTS "SupplierLifecycleEvent_authSyncPending_idx" ON "SupplierLifecycleEvent" ("authSyncPending");
ALTER TABLE "SupplierLifecycleEvent" ENABLE ROW LEVEL SECURITY;

INSERT INTO "SupplierLifecycleEvent" ("id", "supplierId", "userId", "companyName", "supplierEmail", "actorEmail", "nextStatus", "action", "reason")
SELECT 'baseline-' || p.id, p.id, p."userId", p."companyName", u.email, 'System', p.status::text, 'BASELINE', 'Current status when account history was introduced. Earlier changes are not available.'
FROM "SupplierProfile" p JOIN "User" u ON u.id = p."userId"
ON CONFLICT ("id") DO NOTHING;
