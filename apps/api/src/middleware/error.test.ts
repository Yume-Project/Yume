import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { errorHandler } from "./error.js";
import { isDatabaseConnectionError } from "../lib/database-errors.js";

function app() {
  const instance = express();
  instance.use(express.json({ limit: 32 }));
  instance.post("/test", (_req, res) => res.json({ ok: true }));
  instance.get("/database", () => {
    throw Object.assign(
      new Error("Unable to start a transaction in the given time"),
      { code: "P2028" },
    );
  });
  instance.use(errorHandler);
  return instance;
}
describe("HTTP boundary failures", () => {
  it.each([
    ["{", 400],
    [JSON.stringify({ value: "x".repeat(100) }), 413],
  ] as const)(
    "keeps parser failures out of the 500 path",
    async (body, status) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const response = await request(app())
          .post("/test")
          .set("Content-Type", "application/json")
          .send(body)
          .expect(status);
        expect(response.body.error.code).toBe("BAD_REQUEST");
        expect(log).not.toHaveBeenCalled();
      } finally {
        log.mockRestore();
      }
    },
  );
  it("returns a stable unavailable response for a transaction startup timeout", async () => {
    const response = await request(app()).get("/database").expect(503);
    expect(response.body.error.code).toBe("DATABASE_UNAVAILABLE");
  });
  it("terminates cause inspection for cycles and recognizes wrapped connection failures", () => {
    const first: { cause?: object } = {};
    const second = { cause: first };
    first.cause = second;
    expect(isDatabaseConnectionError(first)).toBe(false);
    expect(isDatabaseConnectionError({ cause: { code: "ECONNREFUSED" } })).toBe(
      true,
    );
  });
});
