import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("a stalled PostgreSQL handshake cannot block readiness or liveness indefinitely", async () => {
  const sockets = new Set<Socket>();
  const database = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    // Accept TCP and deliberately never answer the PostgreSQL handshake.
  });
  database.listen(0, "127.0.0.1");
  await once(database, "listening");
  const address = database.address();
  if (!address || typeof address === "string")
    throw new Error("No fixture port");
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(new URL("../src/index.ts", import.meta.url)),
    ],
    {
      env: {
        ...process.env,
        PORT: "0",
        DATABASE_URL: `postgresql://test:test@127.0.0.1:${address.port}/test`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  child.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr.on("data", (chunk) => {
    output += String(chunk);
  });
  try {
    await expect
      .poll(() => output, { timeout: 5000 })
      .toContain('"api_listening"');
    const port = output.match(/"port":(\d+)/)?.[1];
    const base = `http://127.0.0.1:${port}`;
    const started = performance.now();
    const probe = fetch(`${base}/api/ready`, {
      signal: AbortSignal.timeout(6000),
    });
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
    const response = await probe;
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(performance.now() - started).toBeLessThan(5500);
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    expect((await exited)[0]).toBe(0);
  } finally {
    if (child.exitCode === null) child.kill("SIGKILL");
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => database.close(() => resolve()));
  }
}, 12000);
