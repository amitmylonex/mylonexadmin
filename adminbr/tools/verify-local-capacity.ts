// Explicit local-only integration harness. Never reads the configured remote DB.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { createServer, request as httpRequest } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
const target = new URL(process.env.DATABASE_URL || "http://invalid");
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.port, "55491");
assert.equal(target.pathname, "/postgres");
process.env.POSTMARK_ENABLED = "false";
process.env.WHATSAPP_ENABLED = "false";
process.env.SUPABASE_URL = "http://127.0.0.1:4199";
process.env.SUPABASE_PUBLISHABLE_KEY = "local-synthetic-key";
const { prisma } = await import("../src/infrastructure/db.js");
const { buildApp } = await import("../src/app.js");
const { AdminSessionError } = await import("../src/modules/auth/admin-session.js");
const { buyerQuote } = await import("../src/modules/quotes/buyer-quote.js");
if (process.argv.includes("--instance")) {
  const app = buildApp({ resolveSession: async token => {
    if (token !== "local-admin") throw new AdminSessionError(401, "Expired test session");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: process.env.LOCAL_ADMIN_ID } });
    return { id: user.id, email: user.email, fullName: user.fullName, role: user.role };
  } });
  await app.listen({ host: "127.0.0.1", port: Number(process.env.LOCAL_PORT) });
  process.send?.("ready");
  process.on("message", async message => {
    if (message === "stop") { await app.close(); await prisma.$disconnect(); process.exit(0); }
  });
} else {
  const run = randomUUID(), adminId = randomUUID(), buyerId = randomUUID(), supplierUserId = randomUUID();
  const children: ReturnType<typeof fork>[] = [];
  let next = 0;
  const alive = [4291, 4292];
  const balancer = createServer((req, res) => {
    const port = alive[next++ % alive.length];
    const upstream = httpRequest({ host: "127.0.0.1", port, path: req.url, method: req.method, headers: req.headers }, response => {
      res.writeHead(response.statusCode!, { ...response.headers, "x-local-instance": String(port) }); response.pipe(res);
    });
    upstream.setTimeout(10_000, () => upstream.destroy());
    upstream.on("error", () => { res.writeHead(502); res.end(); }); req.pipe(upstream);
  });
  const call = async (path: string, init: RequestInit = {}, port = 4290) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { ...init, signal: AbortSignal.timeout(15_000), headers: { authorization: "Bearer local-admin", "content-type": "application/json", ...init.headers } });
    return { status: response.status, body: await response.json() as any, instance: response.headers.get("x-local-instance") };
  };
  try {
    await prisma.user.createMany({ data: [{ id: adminId, email: `${run}-admin@example.invalid`, role: "ADMIN" }, { id: buyerId, email: `${run}-buyer@example.invalid`, role: "BUYER" }] });
    const supplierUser = await prisma.user.create({ data: { id: supplierUserId, email: `${run}-mill@example.invalid`, role: "SUPPLIER", supplierProfile: { create: { companyName: "Isolated capacity mill", status: "APPROVED", fulfillmentRegions: [] } } }, include: { supplierProfile: true } });
    const rfqIds = Array.from({ length: 1000 }, () => randomUUID());
    await prisma.communicationRequest.createMany({ data: rfqIds.map((id, index) => ({ id, buyerId, rfqNumber: `${run}-${index}`, buyerMessage: "Synthetic capacity fixture", fabricName: `Cotton ${index}`, quantity: 1000, deliveryPincode: "400001", autoRoutedTo: "manual", routingReason: "local test", anonymizedBuyerReference: run, specPayload: {} })) });
    await prisma.$executeRawUnsafe('ANALYZE public.communication_requests');
    const searchPlan = await prisma.$queryRaw`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id FROM public.communication_requests WHERE fabric_name ILIKE ${"%Cotton 9%"} ORDER BY created_at DESC, id ASC LIMIT 25`;
    for (const port of alive) {
      const child = fork(fileURLToPath(import.meta.url), ["--instance"], { execArgv: ["--import", "tsx"], env: { ...process.env, LOCAL_ADMIN_ID: adminId, LOCAL_PORT: String(port) }, stdio: ["ignore", "ignore", "inherit", "ipc"] });
      children.push(child);
      await Promise.race([once(child, "message"), once(child, "exit").then(() => { throw new Error("Instance failed to start"); }), new Promise((_, reject) => setTimeout(() => reject(new Error("Instance startup timeout")), 15000).unref())]);
    }
    balancer.listen(4290, "127.0.0.1"); await once(balancer, "listening");
    assert.equal((await call("/ready", {}, 4291)).status, 200);
    assert.equal((await call("/ready", {}, 4292)).status, 200);
    const sessions = await Promise.all([call("/api/v1/admin/auth/me"), call("/api/v1/admin/auth/me")]);
    assert.ok(sessions.every(r => r.status === 200)); assert.notEqual(sessions[0].instance, sessions[1].instance);
    const path = `/api/v1/admin/rfqs/${rfqIds[0]}`;
    const body = JSON.stringify({ supplierId: supplierUser.supplierProfile!.id, note: "Isolated manual capacity" });
    const matches = await Promise.all([call(`${path}/manual-match`, { method: "POST", body }, 4291), call(`${path}/manual-match`, { method: "POST", body }, 4292)]);
    assert.ok(matches.every(r => r.status === 200)); assert.equal(matches[0].body.match.id, matches[1].body.match.id);
    const matchId = matches[0].body.match.id;
    const detail = await call(path, {}, 4292);
    assert.equal(detail.body.rfq.matches[0].status, "PENDING_ADMIN_REVIEW");
    assert.equal(await prisma.communicationRequestMatch.count({ where: { communicationRequestId: rfqIds[0] } }), 1);
    assert.equal((await prisma.communicationRequestMatch.findUniqueOrThrow({ where: { id: matchId } })).whatsappStatus, null);
    const forward = `/api/v1/admin/rfq-match-approvals/${matchId}/forward`;
    assert.equal((await call(forward, { method: "POST", body: "{}" })).status, 200);
    assert.equal((await call(forward, { method: "POST", body: "{}" })).body.changedCount, 0);
    const quote = await prisma.communicationRequestResponse.create({ data: { requestMatchId: matchId, supplierId: supplierUser.supplierProfile!.id, price: 100, leadTimeDays: 10 } });
    assert.equal(buyerQuote(quote), null);
    assert.equal((await call(`/api/v1/admin/quote-approvals/${quote.id}/approve`, { method: "POST", body: "{}" })).status, 200);
    assert.ok(buyerQuote(await prisma.communicationRequestResponse.findUniqueOrThrow({ where: { id: quote.id } })));
    assert.equal((await call("/api/v1/admin/rfqs?pageSize=5000")).status, 400);
    assert.equal((await call(path, { headers: { authorization: "Bearer expired" } })).status, 401);
    const metrics: Record<string, unknown> = {};
    // Warm both instances, then bounded 100% read workload, 20 active clients.
    for (let n = 0; n < 8; n++) await call("/api/v1/admin/rfqs?pageSize=25");
    for (const [name, url] of [["list", "/api/v1/admin/rfqs?pageSize=25"], ["detail", path], ["search", "/api/v1/admin/rfqs?search=Cotton%209&pageSize=25"], ["mixed90read10write", "/api/v1/admin/rfqs?pageSize=25"]]) {
      const timings: number[] = []; let errors = 0, issued = 0;
      const started = performance.now();
      await Promise.all(Array.from({ length: 20 }, async () => {
        while (true) {
          const index = issued++; if (index >= 100) break;
          const write = name === "mixed90read10write" && index % 10 === 0;
          const at = performance.now();
          const result = write ? await call(`/api/v1/admin/rfqs/${rfqIds[index + 1]}/manual-match`, { method: "POST", body }) : await call(url);
          timings.push(performance.now() - at); if (result.status !== 200) errors++;
        }
      }));
      const elapsed = performance.now() - started; timings.sort((a, b) => a - b);
      metrics[name] = { requests: timings.length, concurrency: 20, rps: Number((timings.length * 1000 / elapsed).toFixed(2)), p95Ms: Number(timings[Math.ceil(timings.length * .95) - 1].toFixed(2)), errors, elapsedMs: Number(elapsed.toFixed(2)) };
    }
    let quotaProbeRequests = 0, quotaStatus = 0;
    while (quotaProbeRequests++ < 350) {
      quotaStatus = (await call("/api/v1/admin/rfqs?pageSize=1", {}, 4291)).status;
      if (quotaStatus === 429) break;
      assert.equal(quotaStatus, 200);
    }
    assert.equal(quotaStatus, 429, "bounded probe must reach the per-instance IP quota");
    const stopped = once(children[0], "exit"); children[0].send("stop"); await stopped;
    alive.shift();
    assert.equal((await call(path)).status, 200);
    assert.equal((await call("/api/v1/admin/auth/me")).status, 200);
    const result = { environment: "Windows loopback; PostgreSQL 18; two Node processes; 3 DB connections per API process; synthetic auth resolver with real DB role lookup", dataset: { rfqs: 1000, suppliers: 1, buyers: 1 }, verified: ["same synthetic session across processes", "concurrent manual retry creates one pending match", "write on one instance read on another", "no notification before forwarding", "forward retry changes zero rows", "buyer serializer hides pending and exposes released quote", "invalid pagination", "expired synthetic session", "service after graceful instance removal"], metrics, limitations: ["Supabase login/provider not exercised", "local balancer removes drained instance explicitly; no production failover claim", "100% reads measured; write concurrency checked separately", "no saturation sweep; first bottleneck not established", "no production capacity projection"] };
    Object.assign(result, { workloadTarget: { activeClients: 20, requestsPerScenario: 100, p95Ms: 500, maxErrors: 0, mix: "three read scenarios plus 90% list reads / 10% manual-match writes" }, quotaProbe: { extraRequestsOnFirstInstance: quotaProbeRequests, status: quotaStatus, firstObservedBottleneck: "Per-instance authentication verification IP quota (300/minute in source); resource saturation not tested" } });
    result.limitations[2] = "Short bursts only; no sustained-throughput or resource-saturation claim";
    result.limitations[3] = "Provider auth bypassed; process-local rate budgets multiply with replica count";
    writeFileSync("../docs/end-to-end-query-plan.json", JSON.stringify(searchPlan, null, 2));
    writeFileSync("../docs/end-to-end-capacity.json", JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally {
    for (const child of children) if (child.connected) child.send("stop");
    balancer.close();
    await prisma.user.deleteMany({ where: { id: { in: [adminId, buyerId, supplierUserId] } } });
    await prisma.$disconnect();
  }
}


