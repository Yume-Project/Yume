import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../types.js";

const {
  findManyMock,
  findUniqueMock,
  countMock,
  createMock,
  updateMock,
  deleteMock,
  transactionMock,
  wordFindManyMock,
  wordCountMock,
} = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
  countMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
  deleteMock: vi.fn(),
  transactionMock: vi.fn(),
  wordFindManyMock: vi.fn(),
  wordCountMock: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    kanji: {
      findMany: findManyMock,
      findUnique: findUniqueMock,
      count: countMock,
      create: createMock,
      update: updateMock,
      delete: deleteMock,
    },
    $transaction: transactionMock,
    word: { findMany: wordFindManyMock, count: wordCountMock },
  },
}));

import { Prisma } from "../../../generated/prisma/client.js";
import kanjiRouter from "./kanji.routes.js";
import { errorHandler, notFoundHandler } from "../../middleware/error.js";

function makeApp(user?: AuthUser) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (user) req.user = user;
    next();
  });
  app.use("/api/kanji", kanjiRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  wordFindManyMock.mockResolvedValue([]);
  wordCountMock.mockResolvedValue(0);
  findUniqueMock.mockResolvedValue({
    id: 1,
    character: "試",
    jlpt: 5,
    strokeCount: 13,
    radical: "言",
    grade: null,
    wordKanjis: [],
  });
  transactionMock.mockImplementation(async (work) =>
    Array.isArray(work)
      ? Promise.all(work)
      : work({
          kanji: {
            create: createMock,
            findUnique: findUniqueMock,
            update: updateMock,
            delete: deleteMock,
          },
          adminAuditLog: { create: vi.fn().mockResolvedValue({}) },
          $executeRaw: vi.fn().mockResolvedValue(0),
        }),
  );
});
const admin: AuthUser = { id: 1, role: "ADMIN" };

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError("Prisma error", {
    code,
    clientVersion: "test",
  });
}

const sampleKanji = [
  {
    id: 1,
    character: "日",
    strokeCount: 4,
    radical: "日",
    jlpt: 5,
    createdAt: new Date("2026-10-10T00:00:00.000Z"),
  },
];

const sampleKanjiDetail = {
  ...sampleKanji[0],
  grade: 1,
  wordKanjis: [
    {
      word: {
        id: 1,
        text: "日本",
        jlpt: 5,
        readings: [{ kana: "にほん", isPrimary: true }],
        senses: [{ glosses: [{ text: "Nhật Bản" }] }],
      },
    },
    {
      word: {
        id: 2,
        text: "日本語",
        jlpt: 5,
        readings: [
          { kana: "にほんご", isPrimary: true },
          { kana: "にっぽんご", isPrimary: false },
        ],
        senses: [{ glosses: [{ text: "tiếng Nhật" }] }],
      },
    },
    {
      word: {
        id: 2,
        text: "日本語",
        jlpt: 5,
        readings: [
          { kana: "にほんご", isPrimary: true },
          { kana: "にっぽんご", isPrimary: false },
        ],
        senses: [{ glosses: [{ text: "tiếng Nhật" }] }],
      },
    },
  ],
};

describe("GET /api/kanji", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findManyMock.mockResolvedValue(sampleKanji);
    countMock.mockResolvedValue(21);
    transactionMock.mockImplementation((queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );
  });

  it("is public for guests", async () => {
    const res = await request(makeApp()).get("/api/kanji");

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(21);
  });

  it("is available to logged-in non-admin users", async () => {
    const res = await request(makeApp({ id: 2, role: "USER" })).get(
      "/api/kanji",
    );

    expect(res.status).toBe(200);
  });

  it("returns the first page with default page size", async () => {
    const res = await request(makeApp(admin)).get("/api/kanji");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      kanji: [
        {
          ...sampleKanji[0],
          createdAt: "2026-10-10T00:00:00.000Z",
        },
      ],
      total: 21,
      page: 1,
      pageSize: 20,
    });
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
  });

  it("orders kanji by id ascending", async () => {
    await request(makeApp()).get("/api/kanji");

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { id: "asc" } }),
    );
  });

  it("returns an empty list when there is no kanji", async () => {
    findManyMock.mockResolvedValue([]);
    countMock.mockResolvedValue(0);

    const res = await request(makeApp(admin)).get("/api/kanji");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ kanji: [], total: 0, page: 1, pageSize: 20 });
  });

  it("applies page and pageSize from the query", async () => {
    const res = await request(makeApp(admin)).get(
      "/api/kanji?page=3&pageSize=5",
    );

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 3, pageSize: 5 });
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 5 }),
    );
  });

  it("filters kanji by character keyword", async () => {
    const res = await request(makeApp(admin))
      .get("/api/kanji")
      .query({ keyword: "日" });

    expect(res.status).toBe(200);
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { character: { contains: "日" } },
            { radical: { contains: "日" } },
          ],
        },
      }),
    );
    expect(countMock).toHaveBeenCalledWith({
      where: {
        OR: [
          { character: { contains: "日" } },
          { radical: { contains: "日" } },
        ],
      },
    });
  });

  it("filters kanji by radical keyword", async () => {
    const res = await request(makeApp(admin))
      .get("/api/kanji")
      .query({ keyword: "氵" });

    expect(res.status).toBe(200);
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { character: { contains: "氵" } },
            { radical: { contains: "氵" } },
          ],
        },
      }),
    );
  });

  it("returns an empty list when keyword has no match", async () => {
    findManyMock.mockResolvedValue([]);
    countMock.mockResolvedValue(0);

    const res = await request(makeApp(admin))
      .get("/api/kanji")
      .query({ keyword: "不存在" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      kanji: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  it("applies the JLPT and keyword filters before counting and paginating", async () => {
    const res = await request(makeApp())
      .get("/api/kanji")
      .query({ jlpt: 5, keyword: "日", page: 2, pageSize: 4 });

    expect(res.status).toBe(200);
    const where = {
      jlpt: 5,
      OR: [{ character: { contains: "日" } }, { radical: { contains: "日" } }],
    };
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 4, take: 4 }),
    );
    expect(countMock).toHaveBeenCalledWith({ where });
  });

  it.each([
    "page=0",
    "page=abc",
    "pageSize=101",
    "pageSize=0",
    "jlpt=6",
    "jlpt=N5",
  ])("returns 400 for invalid query %s", async (query) => {
    const res = await request(makeApp(admin)).get(`/api/kanji?${query}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it("returns 500 when the database is unreachable", async () => {
    findManyMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp(admin)).get("/api/kanji");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});

describe("POST /api/kanji", () => {
  const validInput = {
    character: "雨",
    jlpt: 5,
    strokeCount: 8,
    radical: "雨",
  };

  const createdKanji = {
    id: 28,
    ...validInput,
    createdAt: new Date("2026-11-03T00:00:00.000Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    createMock.mockResolvedValue(createdKanji);
  });

  it("returns 401 for guests", async () => {
    const res = await request(makeApp()).post("/api/kanji").send(validInput);

    expect(res.status).toBe(401);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin user", async () => {
    const res = await request(makeApp({ id: 2, role: "USER" }))
      .post("/api/kanji")
      .send(validInput);

    expect(res.status).toBe(403);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("creates a kanji and returns 201", async () => {
    const res = await request(makeApp(admin))
      .post("/api/kanji")
      .send(validInput);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      kanji: { ...createdKanji, createdAt: "2026-11-03T00:00:00.000Z" },
    });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: validInput }),
    );
  });

  it("stores empty optional fields as null", async () => {
    const res = await request(makeApp(admin))
      .post("/api/kanji")
      .send({ character: " 雨 ", jlpt: 5, strokeCount: null, radical: "雨" });

    expect(res.status).toBe(201);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { character: "雨", jlpt: 5, strokeCount: null, radical: "雨" },
      }),
    );
  });

  it.each([
    ["missing character", { jlpt: 5 }],
    ["empty character", { character: "  ", jlpt: 5 }],
    ["two characters", { character: "日本", jlpt: 5 }],
    ["latin letter", { character: "a", jlpt: 5 }],
    ["hiragana", { character: "あ", jlpt: 5 }],
    ["missing jlpt", { character: "雨" }],
    ["jlpt 0", { character: "雨", jlpt: 0 }],
    ["jlpt 6", { character: "雨", jlpt: 6 }],
    ["jlpt as text", { character: "雨", jlpt: "N5" }],
    ["stroke count 0", { character: "雨", jlpt: 5, strokeCount: 0 }],
    ["stroke count 85", { character: "雨", jlpt: 5, strokeCount: 85 }],
    ["decimal stroke count", { character: "雨", jlpt: 5, strokeCount: 2.5 }],
    ["two-letter radical", { character: "雨", jlpt: 5, radical: "ab" }],
  ])("returns 400 for %s", async (_label, body) => {
    const res = await request(makeApp(admin)).post("/api/kanji").send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(createMock).not.toHaveBeenCalled();
  });

  it("returns 409 when the kanji already exists", async () => {
    createMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      }),
    );

    const res = await request(makeApp(admin))
      .post("/api/kanji")
      .send(validInput);

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "CONFLICT",
      message: "Chữ Kanji này đã tồn tại trong hệ thống!",
    });
  });

  it("returns 500 when the database is unreachable", async () => {
    createMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp(admin))
      .post("/api/kanji")
      .send(validInput);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});

describe("GET /api/kanji/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const { wordKanjis, ...kanji } = sampleKanjiDetail;
    findUniqueMock.mockResolvedValue(kanji);
    wordFindManyMock.mockResolvedValue(
      wordKanjis.slice(0, 2).map((link) => link.word),
    );
    wordCountMock.mockResolvedValue(2);
  });

  it("is public and returns kanji details and related words", async () => {
    const res = await request(makeApp()).get("/api/kanji/1");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      total: 2,
      page: 1,
      pageSize: 20,
      kanji: {
        id: 1,
        character: "日",
        strokeCount: 4,
        radical: "日",
        jlpt: 5,
        grade: 1,
        createdAt: "2026-10-10T00:00:00.000Z",
        words: [
          {
            id: 1,
            text: "日本",
            jlpt: 5,
            readings: ["にほん"],
            meanings: ["Nhật Bản"],
          },
          {
            id: 2,
            text: "日本語",
            jlpt: 5,
            readings: ["にほんご", "にっぽんご"],
            meanings: ["tiếng Nhật"],
          },
        ],
      },
    });
    expect(findUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        select: expect.objectContaining({
          grade: true,
        }),
      }),
    );
  });

  it("returns an empty related word list when the kanji has no links", async () => {
    wordFindManyMock.mockResolvedValue([]);
    wordCountMock.mockResolvedValue(0);

    const res = await request(makeApp()).get("/api/kanji/1");

    expect(res.status).toBe(200);
    expect(res.body.kanji.words).toEqual([]);
  });

  it("returns an empty meanings list when words have no Vietnamese glosses", async () => {
    wordFindManyMock.mockResolvedValue([
      { ...sampleKanjiDetail.wordKanjis[0].word, senses: [{ glosses: [] }] },
    ]);

    const res = await request(makeApp()).get("/api/kanji/1");

    expect(res.status).toBe(200);
    expect(res.body.kanji.words[0].meanings).toEqual([]);
  });

  it("returns 404 when the kanji does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);

    const res = await request(makeApp()).get("/api/kanji/9999");

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({
      code: "NOT_FOUND",
      message: "Không tìm thấy chữ Kanji này!",
    });
  });

  it.each(["abc", "0", "-1", "1.5"])(
    "returns 400 for invalid id %s",
    async (id) => {
      const res = await request(makeApp()).get(`/api/kanji/${id}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
      expect(findUniqueMock).not.toHaveBeenCalled();
    },
  );

  it("returns 500 when the database is unreachable", async () => {
    findUniqueMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp()).get("/api/kanji/1");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});

describe("PUT /api/kanji/:id", () => {
  const validInput = {
    character: "日",
    jlpt: 5,
    strokeCount: 4,
    radical: "日",
  };

  const updatedKanji = {
    id: 1,
    ...validInput,
    createdAt: new Date("2026-10-10T00:00:00.000Z"),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    updateMock.mockResolvedValue(updatedKanji);
  });

  it("returns 401 for guests", async () => {
    const res = await request(makeApp()).put("/api/kanji/1").send(validInput);

    expect(res.status).toBe(401);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin user", async () => {
    const res = await request(makeApp({ id: 2, role: "USER" }))
      .put("/api/kanji/1")
      .send(validInput);

    expect(res.status).toBe(403);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("updates the kanji and returns 200", async () => {
    const res = await request(makeApp(admin))
      .put("/api/kanji/1")
      .send({ ...validInput, character: " 日 ", strokeCount: null });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      kanji: { ...updatedKanji, createdAt: "2026-10-10T00:00:00.000Z" },
    });
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: { character: "日", jlpt: 5, strokeCount: null, radical: "日" },
      }),
    );
  });

  it("returns 400 for an invalid id", async () => {
    const res = await request(makeApp(admin))
      .put("/api/kanji/abc")
      .send(validInput);

    expect(res.status).toBe(400);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it.each([
    ["empty character", { ...validInput, character: "" }],
    ["two characters", { ...validInput, character: "日本" }],
    ["missing jlpt", { ...validInput, jlpt: undefined }],
    ["stroke count 85", { ...validInput, strokeCount: 85 }],
    ["missing radical", { ...validInput, radical: undefined }],
  ])("returns 400 for %s", async (_label, body) => {
    const res = await request(makeApp(admin)).put("/api/kanji/1").send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the kanji does not exist", async () => {
    updateMock.mockRejectedValue(prismaError("P2025"));

    const res = await request(makeApp(admin))
      .put("/api/kanji/9999")
      .send(validInput);

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({
      code: "NOT_FOUND",
      message: "Không tìm thấy chữ Kanji này!",
    });
  });

  it("returns 409 when another kanji already uses the character", async () => {
    updateMock.mockRejectedValue(prismaError("P2002"));

    const res = await request(makeApp(admin))
      .put("/api/kanji/1")
      .send({ ...validInput, character: "月" });

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: "CONFLICT",
      message: "Chữ Kanji này đã tồn tại trong hệ thống!",
    });
  });

  it("returns 500 when the database is unreachable", async () => {
    updateMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp(admin))
      .put("/api/kanji/1")
      .send(validInput);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});

describe("DELETE /api/kanji/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deleteMock.mockResolvedValue(sampleKanji[0]);
  });

  it("returns 401 for guests", async () => {
    const res = await request(makeApp()).delete("/api/kanji/1");

    expect(res.status).toBe(401);
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin user", async () => {
    const res = await request(makeApp({ id: 2, role: "USER" })).delete(
      "/api/kanji/1",
    );

    expect(res.status).toBe(403);
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("deletes the kanji and returns 204", async () => {
    const res = await request(makeApp(admin)).delete("/api/kanji/1");

    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(deleteMock).toHaveBeenCalledWith({ where: { id: 1 } });
  });

  it.each(["abc", "0", "1.5"])("returns 400 for invalid id %s", async (id) => {
    const res = await request(makeApp(admin)).delete(`/api/kanji/${id}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the kanji does not exist", async () => {
    deleteMock.mockRejectedValue(prismaError("P2025"));

    const res = await request(makeApp(admin)).delete("/api/kanji/9999");

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({
      code: "NOT_FOUND",
      message: "Không tìm thấy chữ Kanji này!",
    });
  });

  it("returns 500 when the database is unreachable", async () => {
    deleteMock.mockRejectedValue(new Error("connect ECONNREFUSED"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp(admin)).delete("/api/kanji/1");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});

describe("Kanji bulk metadata routes", () => {
  const writePath = "/api/kanji/bulk-metadata";
  const listPath = "/api/kanji/admin-list";
  const item = { id: 1, expected: 9 };
  const input = { field: "grade", items: [item], value: 10 };

  it("protects the list and mutation from guests and regular users", async () => {
    await request(makeApp()).get(listPath).expect(401);
    await request(makeApp()).patch(writePath).send(input).expect(401);
    const regular = makeApp({ id: 2, role: "USER" });
    await request(regular).get(listPath).expect(403);
    await request(regular).patch(writePath).send(input).expect(403);
  });

  it("includes grade in the admin page using the existing search and pagination", async () => {
    findManyMock.mockResolvedValueOnce([{ ...sampleKanji[0], grade: 9 }]);
    countMock.mockResolvedValueOnce(1);
    transactionMock.mockImplementationOnce((queries) => Promise.all(queries));
    const result = await request(makeApp(admin))
      .get(`${listPath}?jlpt=5&pageSize=20`)
      .expect(200);
    expect(result.body.kanji[0].grade).toBe(9);
    expect(findManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { jlpt: 5 },
        take: 20,
        select: expect.objectContaining({ grade: true }),
      }),
    );
  });

  it.each([
    { ...input, items: [] },
    { ...input, items: [item, item] },
    { ...input, items: [{ ...item, id: -1 }] },
    {
      ...input,
      items: Array.from({ length: 21 }, (_, index) => ({
        ...item,
        id: index + 1,
      })),
    },
    { ...input, value: 7 },
    { ...input, field: "radical" },
    { ...input, jlpt: 4 },
    { ...input, field: "jlpt", items: [{ ...item, expected: 5 }] },
  ])("rejects invalid selections or fields %#", async (body) => {
    await request(makeApp(admin)).patch(writePath).send(body).expect(400);
  });

  it("passes only the selected field to Prisma", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    transactionMock.mockImplementationOnce((write) =>
      write({
        kanji: { updateMany },
        adminAuditLog: { create: vi.fn().mockResolvedValue({}) },
      }),
    );
    await request(makeApp(admin))
      .patch(writePath)
      .send(input)
      .expect(200, { matchedCount: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { OR: [{ id: 1, grade: 9 }] },
      data: { grade: 10 },
    });
  });
});

describe("Kanji admin quality filters", () => {
  const route = "/api/kanji/admin-list";

  it("combines quality filters with the existing keyword and JLPT filters", async () => {
    findManyMock.mockResolvedValueOnce([{ ...sampleKanji[0], grade: 8 }]);
    countMock.mockResolvedValueOnce(21);
    transactionMock.mockImplementationOnce((queries) => Promise.all(queries));

    await request(makeApp(admin))
      .get(route)
      .query({
        quality: "missing-vocabulary-links",
        keyword: "日",
        jlpt: 5,
        page: 2,
        pageSize: 20,
      })
      .expect(200);

    expect(findManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          AND: [
            {
              OR: [
                { character: { contains: "日" } },
                { radical: { contains: "日" } },
              ],
              jlpt: 5,
            },
            { wordKanjis: { none: {} } },
          ],
        },
        skip: 20,
        take: 20,
        orderBy: { id: "asc" },
      }),
    );
  });

  it("rejects unknown filters and keeps them off the public list", async () => {
    await request(makeApp(admin))
      .get(route)
      .query({ quality: "unknown" })
      .expect(400);
    await request(makeApp())
      .get(route)
      .query({ quality: "missing-grade" })
      .expect(401);
    findManyMock.mockResolvedValueOnce([]);
    countMock.mockResolvedValueOnce(0);
    transactionMock.mockImplementationOnce((queries) => Promise.all(queries));
    await request(makeApp())
      .get("/api/kanji?quality=missing-grade")
      .expect(200);
    expect(findManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it("allows replacing an invalid stored JLPT with a supported value", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    transactionMock.mockImplementationOnce((write) =>
      write({
        kanji: { updateMany },
        adminAuditLog: { create: vi.fn().mockResolvedValue({}) },
      }),
    );
    await request(makeApp(admin))
      .patch("/api/kanji/bulk-metadata")
      .send({
        field: "jlpt",
        items: [{ id: 1, expected: 9 }],
        value: 5,
      })
      .expect(200, { matchedCount: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { OR: [{ id: 1, jlpt: 9 }] },
      data: { jlpt: 5 },
    });
  });
});
