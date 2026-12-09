import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
  mkdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { transaction, update } = vi.hoisted(() => ({
  transaction: vi.fn(),
  update: vi.fn(),
}));
vi.mock("../../lib/prisma.js", () => ({
  prisma: { $transaction: transaction },
}));
import { createApp } from "../../app.js";
import router from "./profile.routes.js";
import { updateAvatar } from "./profile.service.js";
import { errorHandler } from "../../middleware/error.js";

let directory: string;
let previous: string | null;
beforeEach(async () => {
  vi.resetAllMocks();
  directory = await mkdtemp(path.join(tmpdir(), "yume-avatar-"));
  vi.spyOn(process, "cwd").mockReturnValue(directory);
  previous = null;
  update.mockImplementation(({ data }) => ({
    id: 1,
    avatarKey: data.avatarKey,
  }));
  transaction.mockImplementation((write) =>
    write({
      $queryRaw: vi.fn().mockResolvedValue([{ id: 1 }]),
      user: {
        findUniqueOrThrow: vi
          .fn()
          .mockImplementation(() => ({ avatarKey: previous })),
        update,
      },
    }),
  );
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});
function app() {
  const instance = express();
  instance.use((req, _res, next) => {
    req.user = { id: 1, role: "USER" };
    next();
  });
  instance.use("/api/users/me", router);
  instance.use(errorHandler);
  return instance;
}
const image = (format: "png" | "jpeg" | "webp") =>
  sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: "red",
    },
  })
    .toFormat(format)
    .toBuffer();

describe("avatar uploads", () => {
  it.each(["png", "jpeg", "webp"] as const)(
    "re-encodes %s bytes under a generated WebP filename",
    async (format) => {
      const response = await request(app())
        .post("/api/users/me/avatar")
        .attach("avatar", await image(format), {
          filename: "untrusted.html",
          contentType: "image/png",
        });
      expect(response.status).toBe(200);
      expect(response.body.user.avatarKey).toMatch(/^1-[\da-f-]+\.webp$/);
      const bytes = await readFile(
        path.join(directory, "uploads", response.body.user.avatarKey),
      );
      expect((await sharp(bytes).metadata()).format).toBe("webp");
    },
  );
  it.each([
    Buffer.from("<script>alert(1)</script>"),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  ])(
    "rejects disguised active content without persisting it",
    async (bytes) => {
      await request(app())
        .post("/api/users/me/avatar")
        .attach("avatar", bytes, {
          filename: "payload.js",
          contentType: "image/png",
        })
        .expect(400);
      expect(transaction).not.toHaveBeenCalled();
    },
  );
  it("rejects oversized uploads", async () => {
    await request(app())
      .post("/api/users/me/avatar")
      .attach("avatar", Buffer.alloc(2 * 1024 * 1024 + 1), {
        filename: "big.png",
        contentType: "image/png",
      })
      .expect(413);
    expect(transaction).not.toHaveBeenCalled();
  });
  it("removes the replacement and retains the old image if persistence fails", async () => {
    const bytes = await image("png");
    await updateAvatar(1, bytes);
    const [old] = await readdir(path.join(directory, "uploads"));
    previous = old;
    const oldBytes = await readFile(path.join(directory, "uploads", old));
    update.mockRejectedValueOnce(new Error("database failure"));
    await expect(updateAvatar(1, bytes)).rejects.toThrow("database failure");
    expect(await readdir(path.join(directory, "uploads"))).toEqual([old]);
    expect(await readFile(path.join(directory, "uploads", old))).toEqual(
      oldBytes,
    );
  });
  it("removes the previous avatar after a successful replacement", async () => {
    const bytes = await image("png");
    const old = await updateAvatar(1, bytes);
    previous = old.avatarKey;
    const current = await updateAvatar(1, bytes);
    expect(await readdir(path.join(directory, "uploads"))).toEqual([
      current.avatarKey,
    ]);
  });
});

it("blocks legacy active files and serves images with restrictive headers", async () => {
  const uploads = path.join(directory, "uploads");
  await mkdir(uploads, { recursive: true });
  await writeFile(
    path.join(uploads, "legacy.html"),
    "<script>alert(1)</script>",
  );
  await writeFile(path.join(uploads, "legacy.js"), "alert(1)");
  await writeFile(path.join(uploads, "safe.png"), await image("png"));
  const instance = createApp();
  await request(instance).get("/uploads/legacy.html").expect(404);
  await request(instance).get("/uploads/legacy.js").expect(404);
  const response = await request(instance).get("/uploads/safe.png").expect(200);
  expect(response.headers["content-type"]).toContain("image/png");
  expect(response.headers["content-security-policy"]).toContain("sandbox");
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
});
