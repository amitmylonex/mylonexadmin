// Explicit live verification. Creates and removes only its own disposable identity;
// never calls any mail API, prints a password, or touches an existing supplier.
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { config } from "../src/config.js";
import { prisma } from "../src/infrastructure/db.js";
import { manageSupplierCredentials } from "../src/modules/suppliers/supplier-credentials.service.js";

const suffix = randomUUID(), supplierId = randomUUID();
const email = `credential-smoke-${suffix}@example.invalid`;
const oldPassword = randomBytes(24).toString("base64url"), newPassword = randomBytes(24).toString("base64url");
const admin = createClient(config.supabaseUrl, config.supabaseSecretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const client = () => createClient(config.supabaseUrl, config.supabasePublishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
let userId: string | undefined;
try {
  const created = await admin.auth.admin.createUser({ email, password: oldPassword, email_confirm: true });
  if (created.error || !created.data.user) throw new Error("Disposable auth account creation failed");
  userId = created.data.user.id;
  await prisma.user.create({ data: { id: userId, email, role: "SUPPLIER", supplierProfile: { create: {
    id: supplierId, companyName: `Disposable credential verification ${suffix}`, status: "PENDING", fulfillmentRegions: [],
  } } } });
  const before = await client().auth.signInWithPassword({ email, password: oldPassword });
  assert.ok(before.data.session, "Initial disposable password must work");
  const refreshToken = before.data.session!.refresh_token;
  const response = await manageSupplierCredentials(supplierId, { userId, action: "password", newPassword, confirmPassword: newPassword, confirmed: true },
    { id: "disposable-verification", email: "verification@example.invalid" });
  const after = await client().auth.signInWithPassword({ email, password: newPassword });
  assert.ok(after.data.session, "New disposable password must work");
  const rejected = await client().auth.signInWithPassword({ email, password: oldPassword });
  assert.ok(rejected.error && !rejected.data.session, "Old disposable password must fail");
  const refresh = await client().auth.refreshSession({ refresh_token: refreshToken });
  assert.ok(refresh.error && !refresh.data.session, "Previous supplier refresh session must be revoked");
  const events = await prisma.supplierLifecycleEvent.findMany({ where: { supplierId } });
  assert.equal(events.length, 1); assert.equal(events[0].action, "CREDENTIAL_SUCCEEDED");
  assert.equal(events[0].actorId, "disposable-verification"); assert.equal(events[0].userId, userId);
  const serialized = JSON.stringify([events, response]);
  for (const secret of [oldPassword, newPassword, refreshToken, after.data.session!.access_token]) assert.ok(!serialized.includes(secret), "Audit and response must omit secrets");
  console.log("PASS: disposable old/new login, refresh-session revocation and secret-free durable audit verified; no emails sent.");
} catch {
  console.error("FAIL: disposable supplier credential verification did not complete. Provider/database errors suppressed to protect secrets.");
  process.exitCode = 1;
} finally {
  if (userId) {
    // Only UUIDs returned for this run's generated email can be cleaned up.
    const owned = await admin.auth.admin.getUserById(userId);
    if (owned.data.user?.email === email) {
      await prisma.supplierLifecycleEvent.deleteMany({ where: { supplierId, userId } });
      await prisma.supplierProfile.deleteMany({ where: { id: supplierId, userId } });
      await prisma.user.deleteMany({ where: { id: userId, email } });
      const cleanup = await admin.auth.admin.deleteUser(userId);
      if (cleanup.error) { console.error("Disposable Auth cleanup needs attention."); process.exitCode = 1; }
      else console.log("Disposable supplier and authentication account removed.");
    } else { console.error("Disposable ownership verification failed; cleanup refused."); process.exitCode = 1; }
  }
  await prisma.$disconnect();
}
