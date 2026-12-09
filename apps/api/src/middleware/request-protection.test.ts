import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  createAuthRateLimits,
  requireTrustedOrigin,
} from "./request-protection.js";
import { errorHandler } from "./error.js";

function app(proxyHops = 0) {
  const instance = express();
  instance.set("trust proxy", proxyHops);
  instance.use(requireTrustedOrigin("https://yume.example"));
  instance.use(createAuthRateLimits());
  instance.use((_req, res) => res.json({ ok: true }));
  instance.use(errorHandler);
  return instance;
}

describe("request origin boundaries", () => {
  it.each(["https://attacker.example", "https://sibling.yume.example", "null"])(
    "rejects writes from %s before reaching the handler",
    async (origin) => {
      await request(app())
        .post("/api/users/me/avatar")
        .set("Origin", origin)
        .expect(403);
    },
  );
  it("accepts same-origin writes, headerless CLI requests and safe cross-origin reads", async () => {
    const instance = app();
    await request(instance)
      .post("/api/auth/logout")
      .set("Origin", "https://yume.example")
      .expect(200);
    await request(instance).post("/api/auth/logout").expect(200);
    await request(instance)
      .get("/api/words")
      .set("Origin", "https://attacker.example")
      .expect(200);
    await request(instance)
      .post("/api/auth/logout")
      .set("Sec-Fetch-Site", "cross-site")
      .expect(403);
  });
});
describe("authentication IP throttles", () => {
  it("returns 429 and retry information after the login budget, independently of registration", async () => {
    const instance = app();
    for (let i = 0; i < 20; i++)
      await request(instance).post("/api/auth/login").expect(200);
    const response = await request(instance)
      .post("/api/auth/login")
      .expect(429);
    expect(response.body.error.code).toBe("RATE_LIMITED");
    expect(response.headers["retry-after"]).toBeDefined();
    expect(response.headers["ratelimit"]).toBeDefined();
    await request(instance).post("/api/auth/register").expect(200);
  });
  it("uses the nearest trusted proxy's client address, not an attacker-prepended address", async () => {
    const instance = app(1);
    for (let i = 0; i < 5; i++)
      await request(instance)
        .post("/api/auth/register")
        .set("X-Forwarded-For", `${i}.1.1.1, 198.51.100.10`)
        .expect(200);
    await request(instance)
      .post("/api/auth/register")
      .set("X-Forwarded-For", "203.0.113.99, 198.51.100.10")
      .expect(429);
    await request(instance)
      .post("/api/auth/register")
      .set("X-Forwarded-For", "198.51.100.11")
      .expect(200);
  });
});
