import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { prisma } from "../../infrastructure/db.js";
import { config } from "../../config.js";
import { PublicError } from "../../common/errors/public-error.js";
import { supplierProvisioner } from "./supplier-provisioning.provider.js";
import type { LifecycleActor } from "./supplier-history.service.js";
import { createSupplierSchema } from "./supplier.schema.js";

export const credentialSchema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["password", "reset-link"]),
  newPassword: createSupplierSchema.shape.password,
  confirmPassword: z.string().max(128).optional(),
  confirmed: z.literal(true),
}).strict().superRefine((value, ctx) => {
  if (value.action === "password" && (!value.newPassword || value.newPassword !== value.confirmPassword))
    ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "Enter matching passwords." });
  if (value.action === "reset-link" && (value.newPassword !== undefined || value.confirmPassword !== undefined))
    ctx.addIssue({ code: "custom", message: "Do not supply passwords when sending a reset link." });
});
export const resetLinkSupported = () => Boolean(config.postmarkEnabled && config.postmarkToken && config.postmarkFrom && config.appBaseUrl && config.supabaseSecretKey);
export interface CredentialProvider {
  verify: (id: string, email: string) => Promise<void>;
  change: (id: string, password: string) => Promise<void>;
  send: (email: string) => Promise<void>;
}
export function credentialProvider(): CredentialProvider {
  if (!config.supabaseUrl || !config.supabaseSecretKey) throw new PublicError(503, "Supplier authentication is not configured.");
  const client = createClient(config.supabaseUrl, config.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    verify: async (id, email) => {
      const { data, error } = await client.auth.admin.getUserById(id);
      if (error || !data.user || data.user.id !== id || data.user.email?.toLowerCase() !== email.toLowerCase())
        throw new PublicError(409, "Supplier login mapping could not be verified. Contact support.");
    },
    change: async (id, password) => {
      // Supabase's password update revokes refresh sessions. Existing access JWTs
      // may remain usable until expiry; do not claim immediate JWT revocation.
      const { error } = await client.auth.admin.updateUserById(id, { password });
      if (error) {
        if (error.code === "weak_password") throw new PublicError(400, "The authentication provider requires a stronger password.");
        if (error.status === 429) throw new PublicError(429, "Too many provider requests. Wait before retrying.");
        throw new PublicError(502, "Password update could not be confirmed. Check account history before retrying.");
      }
    },
    send: async email => {
      if (!resetLinkSupported()) throw new PublicError(503, "Password reset email delivery is not configured.");
      const send = supplierProvisioner("reset").sendPasswordSetup;
      if (!send || !await send(email)) throw new PublicError(502, "Password reset email delivery could not be confirmed.");
    },
  };
}

export async function manageSupplierCredentials(id: string, payload: unknown, actor: LifecycleActor, db = prisma, provider?: CredentialProvider) {
  const input = credentialSchema.parse(payload);
  // Reserve and audit before contacting Auth. The row lock and persisted cooldown
  // serialize repeated requests across API instances without storing secrets.
  const { supplier, event } = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "SupplierProfile" WHERE id=${id} FOR UPDATE`;
    const supplier = await tx.supplierProfile.findUnique({ where: { id }, include: { user: true } });
    if (!supplier) throw new PublicError(404, "Supplier not found");
    if (supplier.userId !== input.userId || supplier.user.role !== "SUPPLIER") throw new PublicError(409, "Selected login does not belong to this supplier.");
    if (supplier.status === "DELETED") throw new PublicError(409, "Deleted supplier credentials cannot be changed.");
    const recent = await tx.supplierLifecycleEvent.findFirst({ where: { supplierId: id, userId: input.userId,
      action: { startsWith: "CREDENTIAL_" }, OR: [{ createdAt: { gte: new Date(Date.now() - 60000) } }, { action: "CREDENTIAL_PENDING" }] } });
    if (recent) throw new PublicError(429, "A credential request is pending or was recently processed. Check account history before retrying.");
    const event = await tx.supplierLifecycleEvent.create({ data: { supplierId: id, userId: input.userId,
      companyName: supplier.companyName, supplierEmail: supplier.user.email, actorId: actor.id, actorEmail: actor.email,
      requestId: actor.requestId, nextStatus: supplier.status, action: "CREDENTIAL_PENDING",
      reason: input.action === "password" ? "Admin password change requested" : "Admin reset email requested" } });
    return { supplier, event };
  });
  try {
    const auth = provider || credentialProvider();
    await auth.verify(input.userId, supplier.user.email);
    if (input.action === "password") await auth.change(input.userId, input.newPassword!);
    else await auth.send(supplier.user.email);
  } catch (error) {
    await db.supplierLifecycleEvent.update({ where: { id: event.id }, data: { action: "CREDENTIAL_FAILED", reason: `${event.reason}; provider operation failed or outcome unconfirmed` } });
    if (error instanceof PublicError) throw error;
    throw new PublicError(502, "Credential operation could not be confirmed. Check account history before retrying.");
  }
  await db.supplierLifecycleEvent.update({ where: { id: event.id }, data: { action: "CREDENTIAL_SUCCEEDED", reason: `${event.reason}; succeeded` } });
  return { message: input.action === "password"
    ? "Password changed. Supplier refresh sessions are revoked; existing access tokens may work until expiry."
    : "Password reset link sent." };
}
