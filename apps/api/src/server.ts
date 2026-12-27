import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { createApp } from "./app";
import { releaseExpiredInvoices } from "./modules/bookings/expiry.service";

const EXPIRY_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`Terakoya API berjalan di http://localhost:${env.PORT}`);
});

const expiryTimer = setInterval(() => {
  void releaseExpiredInvoices().catch((err) => {
    console.error("Gagal menjalankan sweep kedaluwarsa tagihan:", err);
  });
}, EXPIRY_SWEEP_INTERVAL_MS);
expiryTimer.unref();

async function shutdown(signal: string): Promise<void> {
  console.log(`Menerima sinyal ${signal}, menutup server...`);
  clearInterval(expiryTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
