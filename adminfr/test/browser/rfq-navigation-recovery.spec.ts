import { test, expect, type Page } from "@playwright/test";
import { seedAdminSession } from "./admin-session";
const id = "11111111-1111-4111-8111-111111111111";
async function setup(page: Page) {
  await seedAdminSession(page);
  let requests = 0;
  const row = { id, rfqNumber: "RFQ-RECOVERY", fabricName: "Cotton", quantity: 1000, status: "pending", requesterRole: "BUYER", buyer: { fullName: "Buyer", email: "buyer@example.invalid" }, deliveryPincode: "400001", createdAt: "2026-12-01", displayStatus: { label: "pending" }, _count: { matches: 0 } };
  await page.route("http://127.0.0.1:4184/**", r => r.fulfill({ json: {} }));
  await page.route("http://127.0.0.1:4183/**", r => {
    const url = new URL(r.request().url());
    let body: object = {};
    if (url.pathname.endsWith("/auth/me")) body = { user: { id: "synthetic-admin", role: "ADMIN" } };
    else if (url.pathname.endsWith("/rfqs")) { requests++; body = { rfqs: Array.from({ length: 25 }, (_, i) => ({ ...row, rfqNumber: i ? `RFQ-${i}` : row.rfqNumber })), totalCount: 50, totalPages: 2 }; }
    else if (url.pathname.endsWith(`/rfqs/${id}`)) body = { rfq: { ...row, matches: [], specPayload: {} }, totalCount: 0, totalPages: 1 };
    else if (url.pathname.endsWith("/suppliers")) body = { suppliers: [], totalCount: 0, totalPages: 1 };
    return r.fulfill({ json: { success: true, ...body } });
  });
  return () => requests;
}
test("RFQ navigation preserves page, filters and scroll; invalid filters show local errors", async ({ page }) => {
  const count = await setup(page);
  const started = performance.now();
  await page.goto("/admin/rfqs");
  const rfq = page.getByRole("button", { name: "RFQ-RECOVERY", exact: true });
  await expect(rfq).toBeVisible();
  const initialMs = performance.now() - started;
  const minimum = page.getByLabel("Minimum quantity (m)");
  const maximum = page.getByLabel("Maximum quantity (m)");
  await minimum.fill("100"); await maximum.fill("50");
  await expect(maximum).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("alert").filter({ hasText: "Maximum quantity must be" })).toBeVisible();
  await maximum.fill("200");
  await expect(maximum).toHaveAttribute("aria-invalid", "false");
  await expect(rfq).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("50 records · Page 2 of 2")).toBeVisible();
  await page.evaluate(() => scrollTo(0, 500));
  const scroll = await page.evaluate(() => scrollY);
  // Invoke the top row without Playwright scrolling it into view first.
  const detailStarted = performance.now();
  await rfq.evaluate((el: HTMLElement) => el.click());
  await expect(page.getByRole("heading", { name: "Request details", exact: true })).toBeVisible();
  const detailMs = performance.now() - detailStarted;
  const before = count();
  await page.getByRole("button", { name: "All RFQs", exact: true }).click();
  await expect(page.getByText("50 records · Page 2 of 2")).toBeVisible();
  await expect(maximum).toHaveValue("200");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll);
  expect(count()).toBe(before);
  console.log(JSON.stringify({ environment: "Vite dev; synthetic HTTP fixtures; Chromium; single sample", initialRfqMs: initialMs, listToDetailMs: detailMs, returnExtraListRequests: count() - before, restoredScroll: scroll }));
});
