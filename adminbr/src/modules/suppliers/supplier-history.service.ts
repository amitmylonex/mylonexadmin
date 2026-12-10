import { z } from "zod";
import { prisma } from "../../infrastructure/db.js";
import { config } from "../../config.js";
import { createClient } from "@supabase/supabase-js";
import { PublicError } from "../../common/errors/public-error.js";

export interface LifecycleActor { id: string; email: string; requestId?: string }
const historyQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(["ALL", "PENDING", "APPROVED", "SUSPENDED", "PAUSED", "REMOVED", "DELETED"]).default("ALL"),
  search: z.string().trim().max(200).default(""),
});
export async function supplierHistory(query: unknown, supplierId?: string) {
  const q = historyQuery.parse(query);
  const where = { ...(supplierId ? { supplierId } : {}), ...(q.status === "ALL" ? {} : { nextStatus: q.status }),
    ...(q.search ? { OR: ["companyName", "supplierEmail", "actorEmail", "reason"].map(key => ({ [key]: { contains: q.search, mode: "insensitive" as const } })) } : {}) };
  const [events, totalCount] = await Promise.all([
    prisma.supplierLifecycleEvent.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (q.page - 1) * 20, take: 20 }),
    prisma.supplierLifecycleEvent.count({ where }),
  ]);
  return { events, totalCount, page: q.page, totalPages: Math.max(1, Math.ceil(totalCount / 20)) };
}

export async function disableSupplierLogin(userId: string) {
  if (!config.supabaseUrl || !config.supabaseSecretKey) throw new Error("Authentication provider is not configured");
  const client = createClient(config.supabaseUrl, config.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  if (error && error.code !== "user_not_found") throw new Error("Unable to disable supplier login");
}

// Durable pending events survive API restarts; banning an already banned account is safe to retry.
export async function syncSupplierLogin(supplierId?: string, client = prisma, disable = disableSupplierLogin) {
  const pending = await client.supplierLifecycleEvent.findMany({ where: { authSyncPending: true, ...(supplierId ? { supplierId } : {}) }, take: 20, orderBy: { createdAt: "asc" } });
  for (const event of pending) {
    try {
      await disable(event.userId);
      await client.supplierLifecycleEvent.update({ where: { id: event.id }, data: { authSyncPending: false } });
    } catch { /* Keep the event pending for the next scheduled or manual retry. */ }
  }
  return { authSyncPending: await client.supplierLifecycleEvent.count({ where: { authSyncPending: true, ...(supplierId ? { supplierId } : {}) } }) > 0 };
}

export async function retrySupplierLogin(supplierId: string) {
  const supplier = await prisma.supplierProfile.findUnique({ where: { id: supplierId } });
  if (!supplier) throw new PublicError(404, "Supplier not found");
  if (supplier.status !== "DELETED") throw new PublicError(409, "Only deleted accounts need login disablement");
  return syncSupplierLogin(supplierId);
}
