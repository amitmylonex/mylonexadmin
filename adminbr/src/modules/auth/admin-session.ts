import { isLocalToken, verifyLocalToken } from "./local-token.js";
export class AdminSessionError extends Error {
  constructor(public statusCode: number, message: string, public code?: string) { super(message); }
}

/** Looks up the RDS login for a MyloNex token; null when the user has no login. */
export type CredentialLookup = (userId: string) => Promise<{ sessionVersion: number; emailConfirmedAt: Date | null } | null>;
export type LocalVerifier = { secret: string; credentials: CredentialLookup; now?: () => number };

async function localUserId(token: string, local: LocalVerifier | null | undefined) {
  if (!local?.secret) throw new AdminSessionError(401, "Invalid or expired session token");
  const claims = verifyLocalToken(local.secret, token, local.now?.());
  if (!claims) throw new AdminSessionError(401, "Invalid or expired session token");
  let credential;
  try { credential = await local.credentials(claims.sub); }
  catch { throw new AdminSessionError(503, "The database is temporarily unavailable. Admin access could not be verified. Please retry shortly.", "ADMIN_ROLE_LOOKUP_UNAVAILABLE"); }
  // A changed password or "sign out everywhere" bumps session_version and invalidates older tokens.
  if (!credential || credential.sessionVersion !== claims.sv || !credential.emailConfirmedAt) {
    throw new AdminSessionError(401, "Invalid or expired session token");
  }
  return claims.sub;
}

export async function resolveAdminSession(token: string, auth: { getUser: (token: string) => Promise<any> }, users: { findUnique: (query: any) => Promise<any> },
  local?: LocalVerifier | null) {
  let userId: string;
  if (isLocalToken(token)) userId = await localUserId(token, local);
  else {
    // Legacy Supabase session tokens, accepted until Supabase Auth is removed.
    const { data, error } = await auth.getUser(token);
    if (error && (error.status >= 500 || error.name === "AuthRetryableFetchError")) throw new AdminSessionError(503, "Authentication provider unavailable. Retry shortly.");
    if (error || !data?.user?.id) throw new AdminSessionError(401, "Invalid or expired session token");
    userId = data.user.id;
  }
  let user;
  try {
    user = await users.findUnique({ where: { id: userId }, select: { id: true, email: true, fullName: true, role: true } });
  } catch {
    throw new AdminSessionError(503, "The database is temporarily unavailable. Admin access could not be verified. Please retry shortly.", "ADMIN_ROLE_LOOKUP_UNAVAILABLE");
  }
  if (!user || user.role !== "ADMIN") throw new AdminSessionError(403, "Forbidden: Admin privileges required");
  return user;
}
