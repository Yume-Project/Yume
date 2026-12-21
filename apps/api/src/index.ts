import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { disconnectReadiness } from "./lib/readiness.js";
import { startHttpServer } from "./http-lifecycle.js";
import { redis } from "./lib/redis.js";

const port = Number(process.env.PORT ?? 3000);
const shutdownTimeoutMs = Number(process.env.SHUTDOWN_TIMEOUT_MS ?? 10000);
if (
  !Number.isInteger(shutdownTimeoutMs) ||
  shutdownTimeoutMs < 100 ||
  shutdownTimeoutMs > 30000
) {
  throw new Error("SHUTDOWN_TIMEOUT_MS must be an integer from 100 to 30000");
}
let draining = false;
startHttpServer({
  app: createApp({ isDraining: () => draining }),
  port,
  shutdownTimeoutMs,
  onDrain: () => {
    draining = true;
  },
  disconnect: async () => {
    redis.disconnect();
    await Promise.all([prisma.$disconnect(), disconnectReadiness()]);
  },
});
