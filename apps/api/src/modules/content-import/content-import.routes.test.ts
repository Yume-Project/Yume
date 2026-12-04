import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../types.js";
import { errorHandler } from "../../middleware/error.js";
import router from "./content-import.routes.js";

vi.mock("../../lib/prisma.js", () => ({ prisma: {} }));

function makeApp(user?: AuthUser) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = user;
    next();
  });
  app.use("/api/admin/content-import", router);
  app.use(errorHandler);
  return app;
}

const admin = { id: 1, role: "ADMIN" } as const;
const path = "/api/admin/content-import/preview";

describe("content preview upload", () => {
  it("requires an admin before accepting multipart data", async () => {
    await request(makeApp()).post(path).expect(401);
    await request(makeApp({ id: 2, role: "USER" }))
      .post(path)
      .expect(403);
  });

  it("rejects unsupported names, duplicate files and uploads without content", async () => {
    const app = makeApp(admin);
    await request(app).post(path).type("json").send({}).expect(400);
    await request(app)
      .post(path)
      .attach("files", Buffer.from("{}"), "other.ndjson")
      .expect(400);
    await request(app)
      .post(path)
      .attach("files", Buffer.from("{}"), "manifest.json")
      .expect(400);
    await request(app)
      .post(path)
      .attach("files", Buffer.from("{}"), "grammar.ndjson")
      .attach("files", Buffer.from("{}"), "grammar.ndjson")
      .expect(400);
  });

  it("enforces limits on files, lines and records", async () => {
    const app = makeApp(admin);
    await request(app)
      .post(path)
      .attach("files", Buffer.alloc(4 * 1024 * 1024 + 1), "grammar.ndjson")
      .expect(400);
    const line = await request(app)
      .post(path)
      .attach("files", Buffer.alloc(2 * 1024 * 1024 + 1, "a"), "grammar.ndjson")
      .expect(400);
    expect(line.body.error.message).toContain("grammar.ndjson:1");
    await request(app)
      .post(path)
      .attach("files", Buffer.from("{}\n".repeat(10_001)), "grammar.ndjson")
      .expect(400);
  });

  it("reports invalid UTF-8 and malformed NDJSON lines and caps diagnostics", async () => {
    const response = await request(makeApp(admin))
      .post(path)
      .attach(
        "files",
        Buffer.concat([
          Buffer.from([0xff, 10]),
          Buffer.from("{\n".repeat(100)),
        ]),
        "grammar.ndjson",
      )
      .expect(200);
    expect(response.body).toMatchObject({
      counts: { total: 101, valid: 0, invalid: 101 },
      omittedDiagnostics: 1,
      previewToken: null,
    });
    expect(response.body.diagnostics).toHaveLength(100);
    expect(response.body.diagnostics[0]).toMatchObject({
      file: "grammar.ndjson",
      line: 1,
    });
  });

  it("marks all copies of duplicate source IDs and natural keys", async () => {
    const row = {
      sourceId: "x",
      title: "例",
      pattern: "形",
      meaning: "Nghĩa",
      jlpt: null,
      examples: [],
    };
    const input = [row, { ...row, pattern: "別" }, { ...row, sourceId: "y" }];
    const response = await request(makeApp(admin))
      .post(path)
      .attach(
        "files",
        Buffer.from(input.map((record) => JSON.stringify(record)).join("\n")),
        "grammar.ndjson",
      )
      .expect(200);
    expect(response.body).toMatchObject({
      counts: { total: 3, valid: 3, duplicate: 3, new: 0 },
      previewToken: null,
    });
    expect(
      response.body.diagnostics.map(({ line }: { line: number }) => line),
    ).toEqual([1, 2, 3]);
  });

  it("rejects a malformed provenance manifest", async () => {
    await request(makeApp(admin))
      .post(path)
      .attach("files", Buffer.from("{}"), "grammar.ndjson")
      .attach("files", Buffer.from("[]"), "manifest.json")
      .expect(400);
  });
});
