import { buildApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./database/client.js";
import { syncSupplierLogin } from "./modules/suppliers/supplier-history.service.js";
import { startRfqDeliveryWorker } from "./modules/rfqs/notifications/runtime.js";

const app = buildApp();
app.addHook("onReady", async () => { startRfqDeliveryWorker(app); });
let syncingLogins = false;
const syncLogins = async () => {
  if (syncingLogins) return;
  syncingLogins = true;
  try { await syncSupplierLogin(); } catch { app.log.warn("Supplier login disablement retry is pending"); }
  finally { syncingLogins = false; }
};
const loginRetry = setInterval(() => void syncLogins(), 30000);
loginRetry.unref();
app.addHook("onClose", async () => { clearInterval(loginRetry); });
let closing = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    if (closing) return;
    closing = true;
    try { await app.close(); await prisma.$disconnect(); }
    catch { app.log.error("Unable to shut down cleanly"); process.exitCode = 1; }
  });
}

async function start() {
  try {
    await app.listen({ port: config.port, host: config.host });
    app.log.info(`🚀 MyloNex Admin Backend API listening on http://${config.host}:${config.port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
