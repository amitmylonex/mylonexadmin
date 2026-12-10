import test from "node:test";
import assert from "node:assert/strict";
import { createSupplierAccount } from "../src/modules/suppliers/supplier-create.service.js";

const input = { fullName: "Supplier Contact", companyName: "Test Mill", email: "mill@example.test",
  password: "Disposable-test-password", phone: "9876543210", supplierType: "manufacturer" };

for (const enabled of [true, false]) test(`supplier creation persists WhatsApp consent ${enabled}`, async () => {
  let saved: any;
  const tx: any = { $queryRaw: async () => [], supplierProfile: { findFirst: async () => null },
    user: { findFirst: async () => null, create: async ({ data }: any) => {
      saved = data.supplierProfile.create;
      return { id: "user", supplierProfile: { id: "supplier", ...saved } };
    } } };
  const client: any = { $transaction: async (fn: any) => fn(tx) };
  const provider: any = { createUser: async () => "user" };
  await createSupplierAccount({ ...input, whatsappConsent: enabled }, client, provider);
  assert.equal(saved.whatsappConsent, enabled);
  assert.equal(saved.whatsappConsentAt instanceof Date, enabled);
  assert.equal(saved.phone, enabled ? "919876543210" : input.phone);
});

test("invalid WhatsApp number is rejected before provisioning", async () => {
  await assert.rejects(createSupplierAccount({ ...input, phone: "1234567", whatsappConsent: true }, {} as any),
    /valid WhatsApp phone number/);
});
