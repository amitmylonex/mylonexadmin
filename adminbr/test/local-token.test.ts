import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { resolveAdminSession } from "../src/modules/auth/admin-session.js";
import { isLocalToken, verifyLocalToken } from "../src/modules/auth/local-token.js";

const SECRET = "test-secret-that-is-at-least-32-bytes-long";
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
// Mirrors the user API's signAccessToken (mylonex_br src/modules/auth/local/tokens.ts).
function sign(claims: Record<string, unknown>, secret = SECRET, header: object = { alg: "HS256", typ: "JWT", kid: "mylonex-local-1" }) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(header)}.${b64({ sub: "admin-id", email: "admin@example.com", sv: 1, iat: now, exp: now + 900, iss: "mylonex", aud: "mylonex", ...claims })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
const supabaseMustNotBeCalled = { getUser: async () => { throw new Error("Supabase must not be called for MyloNex tokens"); } };
const users = (role: string) => ({ findUnique: async ({ where }: any) => ({ id: where.id, email: "admin@example.com", fullName: null, role }) });
const local = (credential: { sessionVersion: number; emailConfirmedAt: Date | null } | null) => ({ secret: SECRET, credentials: async () => credential });
const confirmed = { sessionVersion: 1, emailConfirmedAt: new Date() };

test("MyloNex tokens verify locally and still require the ADMIN role in the database", async () => {
  const token = sign({});
  assert.ok(isLocalToken(token));
  assert.equal(verifyLocalToken(SECRET, token)?.sub, "admin-id");
  assert.equal((await resolveAdminSession(token, supabaseMustNotBeCalled, users("ADMIN"), local(confirmed))).role, "ADMIN");
  await assert.rejects(resolveAdminSession(token, supabaseMustNotBeCalled, users("BUYER"), local(confirmed)), (e: any) => e.statusCode === 403);
});

test("forged, expired, revoked and unconfigured MyloNex tokens fail closed", async () => {
  const reject = (token: string, verifier: any = local(confirmed)) =>
    assert.rejects(resolveAdminSession(token, supabaseMustNotBeCalled, users("ADMIN"), verifier), (e: any) => e.statusCode === 401);
  await reject(sign({}, "a-different-secret-that-is-32-bytes-long!"));
  await reject(sign({ exp: Math.floor(Date.now() / 1000) - 1 }));
  await reject(sign({ aud: "someone-else" }));
  await reject(sign({}, SECRET, { alg: "none", kid: "mylonex-local-1" }));
  await reject(sign({ sv: 1 }), local({ sessionVersion: 2, emailConfirmedAt: new Date() })); // password changed since
  await reject(sign({}), local(null));                                                        // no RDS login
  await reject(sign({}), local({ sessionVersion: 1, emailConfirmedAt: null }));
  await reject(sign({}), null);                                                               // AUTH_JWT_SECRET not set
  const tampered = sign({}).split(".");
  tampered[1] = b64({ sub: "someone-else" });
  await reject(tampered.join("."));
});

test("a database failure during the session check is reported as unavailable, not as signed in", async () => {
  await assert.rejects(resolveAdminSession(sign({}), supabaseMustNotBeCalled, users("ADMIN"),
    { secret: SECRET, credentials: async () => { throw new Error("db down"); } }), (e: any) => e.statusCode === 503);
});

test("legacy Supabase tokens still go to Supabase during the switch-over", async () => {
  let calls = 0;
  const auth = { getUser: async () => { calls++; return { data: { user: { id: "admin-id" } } }; } };
  assert.equal((await resolveAdminSession("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.sig", auth, users("ADMIN"), local(confirmed))).role, "ADMIN");
  assert.equal(calls, 1);
});
