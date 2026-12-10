import { startHttpServer } from "../../src/http-lifecycle.js";

startHttpServer({
  port: 0,
  shutdownTimeoutMs: Number(process.env.TEST_SHUTDOWN_MS ?? 2000),
  onDrain: () => {},
  disconnect: async () => {
    console.info(JSON.stringify({ event: "test_disconnected" }));
    if (process.env.TEST_HANG_DISCONNECT) await new Promise(() => {});
  },
  app: (_req, res) => {
    console.info(JSON.stringify({ event: "test_request_started" }));
    if (process.env.TEST_HANG_REQUEST) return;
    setTimeout(() => res.end("completed"), 250);
  },
});
