import { FastifyInstance } from "fastify";
import { requireAdminAuth } from "../auth/verify-admin.js";
import { idSchema } from "../../common/pagination/query.js";
import { logAuditEvent } from "../../infrastructure/audit.js";
import { createSupplierAccount } from "./supplier-create.service.js";
import { changeSupplierLifecycle } from "./supplier-status.service.js";
import { supplierHistory, retrySupplierLogin } from "./supplier-history.service.js";
import * as service from "./supplier.service.js";
import { manageSupplierCredentials, resetLinkSupported } from "./supplier-credentials.service.js";
export async function supplierRoutes(app: FastifyInstance) {
  const auth = { preHandler: [requireAdminAuth] };
  app.get("/api/v1/admin/suppliers/:id/credentials", auth, async request => {
    const { supplier } = await service.detail(idSchema.parse(request.params).id);
    return { users: [{ id: supplier.user.id, email: supplier.user.email }], resetLinkSupported: resetLinkSupported() };
  });
  app.post("/api/v1/admin/suppliers/:id/credentials", { ...auth, bodyLimit: 4096 }, request =>
    manageSupplierCredentials(idSchema.parse(request.params).id, request.body,
      { id: request.admin!.id, email: request.admin!.email, requestId: request.id }));
  app.get("/api/v1/admin/suppliers", auth, request => service.list(request.query));
  app.get("/api/v1/admin/suppliers/history", auth, request => supplierHistory(request.query));
  app.get("/api/v1/admin/suppliers/:id/history", auth, request => supplierHistory(request.query, idSchema.parse(request.params).id));
  app.post("/api/v1/admin/suppliers/:id/retry-login-disable", auth, request => retrySupplierLogin(idSchema.parse(request.params).id));
  app.get("/api/v1/admin/suppliers/:id", auth, request => service.detail(idSchema.parse(request.params).id));
  app.post("/api/v1/admin/suppliers", auth, async (request, reply) => {
    const user = await createSupplierAccount(request.body, undefined, undefined, { id: request.admin!.id, email: request.admin!.email, requestId: request.id });
    await logAuditEvent({ actorId: request.admin!.id, actorEmail: request.admin!.email, targetType: "SUPPLIER_PROFILE",
      targetId: user.supplierProfile!.id, action: "CREATE_SUPPLIER_ACCOUNT", reason: "Admin supplier provisioning", requestId: request.id });
    return reply.code(201).send({ supplier: user.supplierProfile, emailSent: user.emailSent, emailStatus: user.emailStatus,
      message: user.passwordProvided ? "Supplier account created with the password you provided. Share it securely with the supplier. They can use password reset to choose a new password. Approval is pending."
        : user.emailStatus === "sent" ? "Supplier account created. Password setup email sent. Approval is pending."
        : user.emailStatus === "failed" ? "Supplier account created. Password setup email failed; ask the supplier to use password reset. Approval is pending."
          : "Supplier account created. Email delivery is disabled; ask the supplier to use password reset. Approval is pending." });
  });
  // Retain POST as a compatibility alias while callers migrate to PATCH.
  app.route({ method: ["PATCH", "POST"], url: "/api/v1/admin/suppliers/:id/status", ...auth, handler: async request => {
    const { id } = idSchema.parse(request.params);
    const result = await changeSupplierLifecycle(id, request.body, { id: request.admin!.id, email: request.admin!.email, requestId: request.id });
    await logAuditEvent({ actorId: request.admin!.id, actorEmail: request.admin!.email, targetType: "SUPPLIER_PROFILE", targetId: id,
      action: "SUPPLIER_STATUS_CHANGED", previousState: { status: result.previousStatus }, newState: { status: result.status }, reason: result.reason, requestId: request.id });
    return { supplier: { id, status: result.status }, authSyncPending: result.authSyncPending };
  } });
  app.post("/api/v1/admin/suppliers/:id/whatsapp-consent", auth, async request => {
    const { id } = idSchema.parse(request.params);
    const result = await service.updateConsent(id, request.body);
    await logAuditEvent({ actorId: request.admin!.id, actorEmail: request.admin!.email, targetType: "SUPPLIER_PROFILE", targetId: id,
      action: result.supplier.whatsappConsent ? "WHATSAPP_CONSENT_RECORDED" : "WHATSAPP_CONSENT_REVOKED",
      reason: "Admin recorded explicit supplier consent decision", requestId: request.id });
    return result;
  });
}
