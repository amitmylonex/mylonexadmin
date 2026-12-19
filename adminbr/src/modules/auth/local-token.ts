import { createHmac, timingSafeEqual } from "node:crypto";

// Verifies access tokens issued by the user API's /api/v1/auth/login (mylonex_br
// src/modules/auth/local/tokens.ts). Keep KEY_ID, issuer and audience in step with it.
const KEY_ID = "mylonex-local-1";
const ISSUER = "mylonex";
const AUDIENCE = "mylonex";

export type LocalClaims = { sub: string; email: string; sv: number; exp: number; iat: number };

const decode = (part: string): unknown => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

export function isLocalToken(token: string) {
  try { return (decode(token.split(".")[0]) as { kid?: unknown })?.kid === KEY_ID; } catch { return false; }
}

export function verifyLocalToken(secret: string, token: string, now = Date.now()): LocalClaims | null {
  if (Buffer.byteLength(secret, "utf8") < 32) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
  const [header, payload, signature] = parts;
  let head: { alg?: unknown; kid?: unknown };
  let claims: Partial<LocalClaims> & { iss?: unknown; aud?: unknown };
  try { head = decode(header) as typeof head; claims = decode(payload) as typeof claims; } catch { return null; }
  if (head?.alg !== "HS256" || head.kid !== KEY_ID) return null;
  const expected = createHmac("sha256", secret).update(`${header}.${payload}`).digest();
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const seconds = Math.floor(now / 1000);
  if (typeof claims.sub !== "string" || !claims.sub || typeof claims.email !== "string" || typeof claims.sv !== "number" ||
      typeof claims.exp !== "number" || typeof claims.iat !== "number" || claims.iss !== ISSUER || claims.aud !== AUDIENCE ||
      claims.exp <= seconds || claims.iat > seconds + 60) return null;
  return claims as LocalClaims;
}
