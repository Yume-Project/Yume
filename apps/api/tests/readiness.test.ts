import request from "supertest";
import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/test";
const { createApp } = await import("../src/app.js");

describe("readiness and draining HTTP boundaries", () => {
  it("keeps health independent of database availability and session cookies", async () => {
    const checkReady = vi
      .fn()
      .mockRejectedValue(new Error("private database failure"));
    const app = createApp({ checkReady });
    await request(app)
      .get("/api/health")
      .set("Cookie", "session=invalid")
      .expect(200, { status: "ok" });
    expect(checkReady).not.toHaveBeenCalled();
    const unavailable = await request(app)
      .get("/api/ready")
      .set("Cookie", "session=invalid")
      .expect(503, { status: "unavailable" });
    expect(unavailable.headers["cache-control"]).toBe("no-store");
    expect(checkReady).toHaveBeenCalledTimes(1);
  });
  it("reports ready when the database answers", async () => {
    await request(createApp({ checkReady: async () => {} }))
      .get("/api/ready")
      .expect(200, { status: "ready" });
  });
  it("rejects new work while draining and leaves health available", async () => {
    const checkReady = vi.fn();
    const app = createApp({ isDraining: () => true, checkReady });
    await request(app).get("/api/health").expect(200, { status: "ok" });
    await request(app).get("/api/ready").expect(503, { status: "draining" });
    const response = await request(app)
      .get("/api/words")
      .expect(503, { status: "draining" });
    expect(response.headers.connection).toBe("close");
    expect(checkReady).not.toHaveBeenCalled();
  });
  it("does not report ready if shutdown starts during the database probe", async () => {
    let draining = false;
    const app = createApp({
      isDraining: () => draining,
      checkReady: async () => {
        draining = true;
      },
    });
    await request(app).get("/api/ready").expect(503, { status: "draining" });
  });
});
