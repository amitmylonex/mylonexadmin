import type { Page } from "@playwright/test";
export async function seedAdminSession(page: Page) {
  await page.addInitScript(() => {
    const expires = Math.floor(Date.now() / 1000) + 3600;
    const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: "synthetic-admin", exp: expires, role: "authenticated" })}.synthetic`;
    localStorage.setItem("mylonex-admin-session", JSON.stringify({ accessToken: token, refreshToken: "synthetic-refresh", expiresAt: expires * 1000, user: { id: "synthetic-admin", email: "admin@example.invalid" } }));
  });
}
