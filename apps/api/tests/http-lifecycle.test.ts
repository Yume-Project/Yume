import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { get } from "node:http";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const children: ChildProcess[] = [];
afterEach(() => {
  for (const child of children.splice(0)) {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
});

async function launch(env: Record<string, string> = {}) {
  const child = spawn(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(new URL("./fixtures/lifecycle-server.ts", import.meta.url)),
    ],
    {
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  children.push(child);
  let output = "";
  child.stdout!.on("data", (chunk) => {
    output += String(chunk);
  });
  child.stderr!.on("data", (chunk) => {
    output += String(chunk);
  });
  await expect
    .poll(() => output, { timeout: 3000 })
    .toContain('"api_listening"');
  const port = Number(output.match(/"port":(\d+)/)?.[1]);
  const exited = once(child, "exit");
  return { child, port, exited, output: () => output };
}

function request(port: number) {
  return new Promise<string>((resolve, reject) => {
    const req = get(`http://127.0.0.1:${port}/slow`, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += String(chunk);
      });
      res.on("end", () => resolve(body));
      res.on("error", reject);
    });
    req.on("error", reject);
  });
}

describe("HTTP process shutdown", () => {
  it.each(["SIGTERM", "SIGINT"] as const)(
    "%s drains an actual in-flight request before disconnecting",
    async (signal) => {
      const instance = await launch();
      const response = request(instance.port);
      await expect.poll(instance.output).toContain('"test_request_started"');
      instance.child.kill(signal);
      await expect.poll(instance.output).toContain('"api_draining"');
      // A repeated signal must not terminate an in-flight drain.
      instance.child.kill(signal);
      expect(await response).toBe("completed");
      expect((await instance.exited)[0]).toBe(0);
      expect(instance.output()).toContain('"test_disconnected"');
      expect(instance.output()).toContain('"api_stopped"');
    },
  );

  it("forces exit when an in-flight request exceeds the deadline", async () => {
    const instance = await launch({
      TEST_HANG_REQUEST: "1",
      TEST_SHUTDOWN_MS: "100",
    });
    // Attach rejection handling immediately: the deadline will sever this socket.
    const response = request(instance.port).catch(() => "closed");
    await expect.poll(instance.output).toContain('"test_request_started"');
    instance.child.kill("SIGTERM");
    expect((await instance.exited)[0]).toBe(1);
    expect(await response).toBe("closed");
    expect(instance.output()).toContain('"api_shutdown_timeout"');
    expect(instance.output()).not.toContain('"test_disconnected"');
  });

  it("also bounds a stalled database disconnect", async () => {
    const instance = await launch({
      TEST_HANG_DISCONNECT: "1",
      TEST_SHUTDOWN_MS: "100",
    });
    instance.child.kill("SIGTERM");
    expect((await instance.exited)[0]).toBe(1);
    expect(instance.output()).toContain('"test_disconnected"');
    expect(instance.output()).toContain('"api_shutdown_timeout"');
  });
});
