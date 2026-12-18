import {allowAuthVerification, allowAuthEndpoint} from "../../common/auth/request-limit.js";
import { resolveAdminSession, AdminSessionError, type LocalVerifier } from "./admin-session.js";
import { allowAdminWrite } from "./write-limit.js";
import { FastifyRequest, FastifyReply } from "fastify";
import { createClient } from "@supabase/supabase-js";
import { config } from "../../config.js";
import { prisma } from "../../infrastructure/db.js";
import type { UserRole } from "@prisma/client";

const supabase = createClient(config.supabaseUrl, config.supabasePublishableKey);

// MyloNex sign-in tokens: signature checked with the shared secret, session checked in RDS.
const local: LocalVerifier | null = config.authJwtSecret ? {
  secret: config.authJwtSecret,
  credentials: async userId => {
    const rows = await prisma.$queryRaw<{ session_version: number; email_confirmed_at: Date | null }[]>`
      SELECT session_version, email_confirmed_at FROM auth_credentials WHERE user_id = ${userId}`;
    return rows[0] ? { sessionVersion: rows[0].session_version, emailConfirmedAt: rows[0].email_confirmed_at } : null;
  },
} : null;

export interface AdminUser {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
}

declare module "fastify" {
  interface FastifyRequest {
    admin?: AdminUser;
  }
}

export type AdminSessionResolver = (token: string) => Promise<AdminUser>;
export function createAdminAuthenticator(resolve: AdminSessionResolver = token => resolveAdminSession(token, supabase.auth, prisma.user, local)) {
 return async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
) {
  // Global namespace protection and older route hooks share this verified identity.
  if (request.admin?.role === "ADMIN") return;
  if (request.admin) return reply.code(403).send({error:"Admin privileges required"});
  if (request.url.split("?")[0].startsWith("/api/v1/admin/auth/") && !allowAuthEndpoint(request.ip)) {
    return reply.header("Retry-After", "60").code(429).send({ error: "Too many session checks. Retry shortly." });
  }
  const authHeader = request.headers.authorization;
  if (!authHeader || !/^Bearer\s+\S+$/i.test(authHeader)) {
    return reply.status(401).send({ error: "Missing or invalid authorization header" });
  }

  if(!allowAuthVerification(request.ip))return reply.header("Retry-After","60").code(429).send({error:"Too many authentication checks. Wait a minute and retry."});
  const token = authHeader.replace(/^Bearer\s+/i, "");

  try {
    const dbUser = await resolve(token);
    if (dbUser.role !== "ADMIN") return reply.code(403).send({error:"Admin privileges required"});
    request.admin = dbUser;
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !allowAdminWrite(dbUser.id)) {
      return reply.header("Retry-After", "60").code(429).send({ error: "Too many admin changes. Wait a minute and retry." });
    }
  } catch (err: any) {
    if (err instanceof AdminSessionError) return reply.code(err.statusCode).send({ error: { code: err.code || (err.statusCode === 503 ? "AUTH_PROVIDER_UNAVAILABLE" : err.statusCode === 403 ? "FORBIDDEN" : "UNAUTHORIZED"), message: err.message } });
    request.log.error({ requestId: request.id }, "Authentication provider unavailable");
    return reply.status(503).send({ error: "Unable to verify Admin access. Retry shortly." });
  }
 };
}
export const requireAdminAuth = createAdminAuthenticator();
