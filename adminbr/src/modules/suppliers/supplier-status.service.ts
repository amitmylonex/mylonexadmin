import { z } from "zod";
import { SupplierStatus } from "@prisma/client";
import { prisma } from "../../infrastructure/db.js";
import { PublicError } from "../../common/errors/public-error.js";
import { syncSupplierLogin, type LifecycleActor } from "./supplier-history.service.js";
const targetStatus = z.enum(["APPROVED", "SUSPENDED", "PAUSED", "REMOVED", "DELETED"]);
export const statusChangeSchema = z.object({ expectedCurrentStatus: z.nativeEnum(SupplierStatus).optional(),
  nextStatus: targetStatus.optional(), status: targetStatus.optional(),
  confirmation: z.string().optional(),
  reason: z.string().trim().min(5, "Audit reason must be at least 5 characters").max(2000).default("Admin supplier governance update"),
}).refine(input => Boolean(input.status || input.nextStatus) && !(input.status && input.nextStatus && input.status !== input.nextStatus), "Choose one consistent target status");
export async function transitionSupplier(id: string, payload: unknown, profiles = prisma.supplierProfile) {
  const input = statusChangeSchema.parse(payload);
  const existing = await profiles.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) throw Object.assign(new Error("Supplier not found"), { statusCode: 404 });
  const nextStatus = (input.status || input.nextStatus)!;
  if (existing.status === "DELETED") throw new PublicError(409, "Deleted supplier accounts cannot be reactivated");
  const expected = input.expectedCurrentStatus || existing.status;
  if (expected === nextStatus) throw Object.assign(new Error("Supplier already has this status"), { statusCode: 400 });
  const changed = await profiles.updateMany({ where: { id, status: expected }, data: { status: nextStatus } });
  if (!changed.count) throw Object.assign(new Error("Supplier status changed. Refresh and try again."), { statusCode: 409 });
  return { previousStatus: expected, status: nextStatus, reason: input.reason };
}

export async function changeSupplierLifecycle(id: string, payload: unknown, actor: LifecycleActor, client = prisma, sync = syncSupplierLogin) {
  const input = statusChangeSchema.parse(payload);
  if (!input.expectedCurrentStatus) throw new PublicError(400, "The current supplier status is required. Refresh and try again.");
  if (!input.reason || input.reason === "Admin supplier governance update") throw new PublicError(400, "Provide a reason for this account change");
  const result = await client.$transaction(async tx => {
    // Serializes transitions and prevents stale changes or duplicate history.
    await tx.$queryRaw`SELECT id FROM "SupplierProfile" WHERE id=${id} FOR UPDATE`;
    const supplier = await tx.supplierProfile.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
    if (!supplier) throw new PublicError(404, "Supplier not found");
    if (supplier.status !== input.expectedCurrentStatus) throw new PublicError(409, "Supplier status changed. Refresh and try again.");
    const nextStatus = (input.status || input.nextStatus)!;
    if (nextStatus === "DELETED" && input.confirmation !== "DELETE") throw new PublicError(400, "Type DELETE to confirm account deletion");
    const changed = await transitionSupplier(id, input, tx.supplierProfile);
    await tx.supplierLifecycleEvent.create({ data: { supplierId: id, userId: supplier.userId, companyName: supplier.companyName,
      supplierEmail: supplier.user.email, actorId: actor.id, actorEmail: actor.email, requestId: actor.requestId,
      previousStatus: changed.previousStatus, nextStatus: changed.status, action: changed.status === "DELETED" ? "ACCOUNT_DELETED" : "STATUS_CHANGED",
      reason: changed.reason, authSyncPending: changed.status === "DELETED" } });
    return changed;
  });
  const login = result.status === "DELETED" ? await sync(id) : { authSyncPending: false };
  return { ...result, ...login };
}
