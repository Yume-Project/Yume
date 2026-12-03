import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../types.js";

const { findManyMock, findUniqueMock, updateMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
  updateMock: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    readingPassage: {
      findMany: findManyMock,
      findUnique: findUniqueMock,
      update: updateMock,
    },
  },
}));

import readingRouter from "./reading.routes.js";
import { errorHandler, notFoundHandler } from "../../middleware/error.js";

function makeApp(user?: AuthUser) {
  const app = express();
  app.use(express.json());

  app.use((req, _res, next) => {
    if (user) req.user = user;
    next();
  });

  app.use("/api/reading", readingRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const user: AuthUser = { id: 2, role: "USER" };
const admin: AuthUser = { id: 3, role: "ADMIN" };

const samplePassages = [
  { id: 1, title: "私の一日", jlpt: 5 },
  { id: 2, title: "日本の文化", jlpt: 4 },
];

const samplePassageDetail = {
  id: 1,
  title: "私の一日",
  content: "私は毎朝六時に起きます。",
  jlpt: 5,
};

describe("admin Reading editor", () => {
  const question = {
    question: "何時に起きますか。",
    options: ["六時", "七時", "八時", "九時"],
    correctIndex: 0,
    position: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    findUniqueMock.mockResolvedValue({
      ...samplePassageDetail,
      questions: [question],
    });
    updateMock.mockResolvedValue(samplePassageDetail);
  });

  it.each([
    [undefined, 401],
    [user, 403],
  ] as const)(
    "does not expose the editable answer key to %j",
    async (viewer, status) => {
      const response = await request(makeApp(viewer)).get(
        "/api/reading/1/edit",
      );
      expect(response.status).toBe(status);
      expect(findUniqueMock).not.toHaveBeenCalled();
    },
  );

  it("loads stored questions and the answer key for admins", async () => {
    const response = await request(makeApp(admin)).get("/api/reading/1/edit");
    expect(response.status).toBe(200);
    expect(response.body.passage.questions).toEqual([question]);
  });

  it("keeps question rows on a text-only update", async () => {
    const response = await request(makeApp(admin))
      .put("/api/reading/1?preserveQuestions=true")
      .send({
        ...samplePassageDetail,
        title: "新しい題名",
        questions: [question],
      });
    expect(response.status).toBe(200);
    const update = updateMock.mock.calls[0]?.[0];
    expect(update.data.title).toBe("新しい題名");
    expect(update.data).not.toHaveProperty("questions");
  });

  it("keeps the existing replacement contract for explicit question updates", async () => {
    await request(makeApp(admin))
      .put("/api/reading/1")
      .send({ ...samplePassageDetail, questions: [question] })
      .expect(200);
    expect(updateMock.mock.calls[0]?.[0].data.questions).toEqual({
      deleteMany: {},
      create: [question],
    });
  });
});

describe("GET /api/reading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findManyMock.mockResolvedValue(samplePassages);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is public for guests", async () => {
    const res = await request(makeApp()).get("/api/reading");

    expect(res.status).toBe(200);
    expect(findManyMock).toHaveBeenCalled();
  });

  it("returns the reading passage list with basic information", async () => {
    const res = await request(makeApp(user)).get("/api/reading");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      passages: samplePassages,
    });
  });

  it("selects only required fields and applies stable ordering", async () => {
    await request(makeApp(user)).get("/api/reading");

    expect(findManyMock).toHaveBeenCalledWith({
      select: {
        id: true,
        title: true,
        jlpt: true,
      },
      orderBy: [{ jlpt: "asc" }, { title: "asc" }, { id: "asc" }],
    });
  });

  it("returns compact excerpts instead of the full text when requested", async () => {
    const longText = "𠮷".repeat(161);
    findManyMock.mockResolvedValue([
      {
        ...samplePassages[0],
        content: "  朝ごはんを食べます。\n 学校へ行きます。 ",
      },
      { ...samplePassages[1], content: longText },
    ]);

    const res = await request(makeApp()).get(
      "/api/reading?includeExcerpt=true",
    );

    expect(res.status).toBe(200);
    expect(res.body.passages).toEqual([
      {
        ...samplePassages[0],
        excerpt: "朝ごはんを食べます。 学校へ行きます。",
      },
      { ...samplePassages[1], excerpt: `${"𠮷".repeat(160)}…` },
    ]);
    expect(findManyMock).toHaveBeenCalledOnce();
  });

  it("returns an empty list when no reading passages exist", async () => {
    findManyMock.mockResolvedValue([]);

    const res = await request(makeApp(user)).get("/api/reading");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ passages: [] });
  });

  it("returns 500 when the database is unreachable", async () => {
    findManyMock.mockRejectedValue(new Error("connect ECONNREFUSED"));

    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp(user)).get("/api/reading");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});

describe("GET /api/reading/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUniqueMock.mockResolvedValue(samplePassageDetail);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the full reading passage detail", async () => {
    const res = await request(makeApp(user)).get("/api/reading/1");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      passage: samplePassageDetail,
    });
  });

  it("selects the required detail fields by passage ID", async () => {
    await request(makeApp(user)).get("/api/reading/1");

    expect(findUniqueMock).toHaveBeenCalledWith({
      where: { id: 1 },
      select: {
        id: true,
        title: true,
        content: true,
        translation: true,
        jlpt: true,
      },
    });
  });

  it("returns 400 when the passage ID is invalid", async () => {
    const res = await request(makeApp(user)).get("/api/reading/abc");

    expect(res.status).toBe(400);
    expect(findUniqueMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the passage does not exist", async () => {
    findUniqueMock.mockResolvedValue(null);

    const res = await request(makeApp(user)).get("/api/reading/9999");

    expect(res.status).toBe(404);
    expect(findUniqueMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 9999 },
      }),
    );
  });

  it("returns 500 when the database is unreachable", async () => {
    findUniqueMock.mockRejectedValue(new Error("connect ECONNREFUSED"));

    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(makeApp(user)).get("/api/reading/1");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL");
  });
});
