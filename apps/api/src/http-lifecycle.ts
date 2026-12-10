import { createServer, type RequestListener } from "node:http";

export function startHttpServer({
  app,
  port,
  onDrain,
  disconnect,
  shutdownTimeoutMs = 10000,
}: {
  app: RequestListener;
  port: number;
  onDrain: () => void;
  disconnect: () => Promise<void>;
  shutdownTimeoutMs?: number;
}) {
  let stopping = false;
  const server = createServer((req, res) => {
    res.once("finish", () => {
      // A connection can become idle after close() has swept existing idle
      // sockets. End it after flushing the in-flight response as well.
      if (stopping) req.socket.end();
    });
    app(req, res);
  });
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    onDrain();
    console.info(JSON.stringify({ event: "api_draining" }));
    const deadline = setTimeout(() => {
      console.error(JSON.stringify({ event: "api_shutdown_timeout" }));
      server.closeAllConnections();
      process.exit(1);
    }, shutdownTimeoutMs);
    server.close(() => {
      void disconnect().then(
        () => {
          clearTimeout(deadline);
          console.info(JSON.stringify({ event: "api_stopped" }));
          process.exit(0);
        },
        () => {
          console.error(JSON.stringify({ event: "api_disconnect_failed" }));
          process.exit(1);
        },
      );
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  server.listen(port, () => {
    const address = server.address();
    console.info(
      JSON.stringify({
        event: "api_listening",
        port: address && typeof address === "object" ? address.port : port,
        commit: process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT_SHA,
      }),
    );
  });
  return server;
}
