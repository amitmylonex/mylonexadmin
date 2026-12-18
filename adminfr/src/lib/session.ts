/*
 * Admin sign-in through the MyloNex auth API (/api/v1/auth/* on the user API, backed by RDS).
 * The admin API verifies the issued access tokens and enforces the ADMIN role on every request.
 */

export type AdminSession = { accessToken: string; refreshToken: string; expiresAt: number; user: { id: string; email: string } };
type ApiSession = { accessToken: string; refreshToken: string; expiresIn: number; user: { id: string; email: string } };
type Listener = (session: AdminSession | null) => void;

const STORAGE_KEY = "mylonex-admin-session";
const REFRESH_MARGIN_MS = 60_000;
const listeners = new Set<Listener>();
let memory: AdminSession | null = null;
let refreshing: Promise<AdminSession | null> | null = null;

export class SignInError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function authBase() {
  const base = import.meta.env.VITE_AUTH_API_URL || import.meta.env.VITE_USER_API_URL || "http://localhost:4000";
  return String(base).replace(/\/$/, "") + "/api/v1/auth";
}

function read(): AdminSession | null {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as AdminSession | null;
    if (value && typeof value.accessToken === "string" && typeof value.refreshToken === "string" &&
        typeof value.expiresAt === "number" && typeof value.user?.id === "string") return value;
  } catch { /* fall through */ }
  return memory;
}

function notify(session: AdminSession | null) {
  for (const listener of listeners) listener(session);
}

function save(result: ApiSession): AdminSession {
  const session = { accessToken: result.accessToken, refreshToken: result.refreshToken,
    expiresAt: Date.now() + result.expiresIn * 1000, user: { id: result.user.id, email: result.user.email } };
  memory = session;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(session)); } catch { /* memory only */ }
  return session;
}

function clear() {
  memory = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}

async function post<T>(path: string, body: unknown): Promise<{ status: number; data: T | null }> {
  let response: Response;
  try {
    response = await fetch(authBase() + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new SignInError(0, "Could not reach MyloNex. Check your connection and try again.");
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  return { status: response.status, data };
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key === STORAGE_KEY) notify(event.newValue ? read() : null);
  });
}

export function getSession() {
  return read();
}

export async function signIn(email: string, password: string) {
  const { status, data } = await post<ApiSession & { message?: string }>("/login", { email: email.trim().toLowerCase(), password });
  if (status !== 200 || !data?.accessToken) {
    const message = status === 400 ? "Email or password is incorrect." :
      (status === 403 || status === 429) && data?.message ? data.message : "Could not sign in. Please try again.";
    throw new SignInError(status, message);
  }
  const session = save(data);
  notify(session);
  return session;
}

async function refresh(stale: AdminSession): Promise<AdminSession | null> {
  const { status, data } = await post<ApiSession>("/refresh", { refreshToken: stale.refreshToken });
  if (status === 200 && data?.accessToken) return save(data);
  if (status >= 500) throw new SignInError(status, "MyloNex is temporarily unavailable.");
  const latest = read(); // another tab may have refreshed first
  if (latest && latest.refreshToken !== stale.refreshToken) return latest;
  clear();
  notify(null);
  return null;
}

/** Returns a valid access token, refreshing it shortly before it expires; undefined when signed out. */
export async function getAccessToken() {
  const session = read();
  if (!session) return undefined;
  if (session.expiresAt - REFRESH_MARGIN_MS > Date.now()) return session.accessToken;
  refreshing ??= refresh(session).finally(() => { refreshing = null; });
  return (await refreshing)?.accessToken;
}

export async function signOut() {
  const session = read();
  if (session) await post("/logout", { refreshToken: session.refreshToken }).catch(() => undefined);
  clear();
  notify(null);
}

/** Clears the local session without contacting the server (used after a 401). */
export function forgetSession() {
  clear();
  notify(null);
}

export function onSessionChange(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
