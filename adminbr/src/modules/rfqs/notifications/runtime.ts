import type { FastifyInstance } from "fastify";
import { drainQueuedRfqNotifications } from "../../notifications/rfq-queue.js";
import { drainRfqResends } from "../../notifications/rfq-resends.js";
import { createWhatsAppSender } from "./provider.js";

export function startRfqDeliveryWorker(app: FastifyInstance) {
  if (process.env.RFQ_NOTIFICATION_WORKER_ENABLED !== "true" || process.env.WHATSAPP_ENABLED !== "true") return;
  // Validate before claiming any durable jobs, so a configuration error leaves them queued.
  const send = createWhatsAppSender();
  let running: Promise<void> | undefined;
  const tick = () => {
    if (running) return;
    running = (async () => {
      await drainQueuedRfqNotifications(send);
      await drainRfqResends(send);
    })().catch(() => { app.log.error("Supplier WhatsApp delivery worker failed; check RFQ Tracking for delivery state"); })
      .finally(() => { running = undefined; });
  };
  const timer = setInterval(tick, 1000);
  timer.unref();
  tick();
  app.addHook("preClose", async () => { clearInterval(timer); await running; });
  app.log.info("Supplier WhatsApp RFQ delivery worker started");
}
