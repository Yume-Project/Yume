import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../../types.js";

const {
  findManyMock,
  findUniqueMock,
  updateMock,
  countMock,
  transactionMock,
  queryRawMock,
} = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
  updateMock: vi.fn(),
  countMock: vi.fn(),
  transactionMock: vi.fn(),
  queryRawMock: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    $transaction: transactionMock,
    $queryRaw: queryRawMock,
    readingPassage: {
      findMany: findManyMock,
      count: countMock,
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

beforeEach(() => {
  countMock.mockResolvedValue(2);
  transactionMock.mockImplementation((work) =>
    Array.isArray(work)
      ? Promise.all(work)
      : work({
          readingPassage: { updateMany: updateMock },
          adminAuditLog: { create: vi.fn() },
        }),
  );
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
      total: 2,
      page: 1,
      pageSize: 20,
    });
  });

  it("selects only required fields and applies stable ordering", async () => {
    await request(makeApp(user)).get("/api/reading");

    expect(findManyMock).toHaveBeenCalledWith({
      where: {},
      skip: 0,
      take: 20,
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
    countMock.mockResolvedValue(0);

    const res = await request(makeApp(user)).get("/api/reading");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ passages: [], total: 0, page: 1, pageSize: 20 });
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

describe("Reading bulk JLPT", () => {
  const listPath = "/api/reading/admin-list";
  const writePath = "/api/reading/bulk-jlpt";
  const item = { id: 1, expectedJlpt: 5 };
  const input = { items: [item], jlpt: null };

  it.each([
    [undefined, 401],
    [user, 403],
  ] as const)("protects both routes for %j", async (viewer, status) => {
    await request(makeApp(viewer)).get(listPath).expect(status);
    await request(makeApp(viewer)).patch(writePath).send(input).expect(status);
  });

  it("returns a bounded, filtered page with excerpts", async () => {
    findManyMock.mockResolvedValueOnce([
      { ...samplePassages[0], content: " 日本語  です。" },
    ]);
    countMock.mockResolvedValueOnce(21);
    transactionMock.mockImplementationOnce((queries) => Promise.all(queries));
    await request(makeApp(admin))
      .get(`${listPath}?page=2&jlpt=5`)
      .expect(200, {
        passages: [{ ...samplePassages[0], excerpt: "日本語 です。" }],
        page: 2,
        pageSize: 20,
        total: 21,
      });
    expect(findManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { jlpt: 5 },
        orderBy: [{ jlpt: "asc" }, { title: "asc" }, { id: "asc" }],
        skip: 20,
        take: 20,
      }),
    );
    await request(makeApp(admin)).get(`${listPath}?page=0&jlpt=6`).expect(400);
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
    { ...input, jlpt: 6 },
    { ...input, translation: "Không hợp lệ" },
  ])("rejects invalid input %#", async (body) => {
    await request(makeApp(admin)).patch(writePath).send(body).expect(400);
  });

  it("updates only JLPT for reviewed values", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    transactionMock.mockImplementationOnce((write) =>
      write({
        readingPassage: { updateMany },
        adminAuditLog: { create: vi.fn().mockResolvedValue({}) },
      }),
    );
    await request(makeApp(admin))
      .patch(writePath)
      .send(input)
      .expect(200, { matchedCount: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { OR: [{ id: 1, jlpt: 5 }] },
      data: { jlpt: null },
    });
  });
});

describe("Reading quality filters", () => {
  const route = "/api/reading/admin-list";

  it.each([
    [undefined, 401],
    [user, 403],
  ] as const)(
    "protects quiz quality findings from %j",
    async (viewer, status) => {
      await request(makeApp(viewer))
        .get(route)
        .query({ quality: "invalid-answer-index" })
        .expect(status);
    },
  );

  it("returns the issue count without publishing quiz answer contents", async () => {
    await request(makeApp(admin))
      .get(route)
      .query({ quality: "unknown" })
      .expect(400);
    queryRawMock.mockResolvedValueOnce([
      {
        total: 1,
        passages: [
          {
            id: 1,
            title: "例",
            jlpt: 5,
            content: " 私は 元気。 ",
            qualityIssueCount: 2,
          },
        ],
      },
    ]);
    await request(makeApp(admin))
      .get(route)
      .query({
        quality: "duplicate-answer-options",
        jlpt: 5,
      })
      .expect(200, {
        total: 1,
        page: 1,
        pageSize: 20,
        passages: [
          {
            id: 1,
            title: "例",
            jlpt: 5,
            excerpt: "私は 元気。",
            qualityIssueCount: 2,
          },
        ],
      });
  });

  it("leaves the public list unchanged when a quality parameter is supplied", async () => {
    queryRawMock.mockClear();
    findManyMock.mockResolvedValueOnce(samplePassages);
    await request(makeApp())
      .get("/api/reading?quality=missing-questions")
      .expect(200, {
        passages: samplePassages,
        total: 2,
        page: 1,
        pageSize: 20,
      });
    expect(queryRawMock).not.toHaveBeenCalled();
  });
});

describe("reading submission snapshots", () => {
  const createResult = vi.fn();
  const createDetails = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    createResult.mockImplementation(({ data }) => ({ id: 10, ...data }));
    createDetails.mockResolvedValue({ count: 1 });
    transactionMock.mockImplementation((write) =>
      write({
        $executeRaw: vi.fn().mockResolvedValue(0),
        $queryRaw: vi.fn().mockResolvedValue([{ id: 1 }]),
        readingQuestion: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 4,
              passageId: 1,
              options: ["A", "B", "C", "D"],
              correctIndex: 0,
            },
          ]),
        },
        readingResult: { create: createResult },
        readingResultDetail: { createMany: createDetails },
      }),
    );
  });
  it("grades current questions and preserves the success response", async () => {
    const response = await request(makeApp(user))
      .post("/api/reading/submit")
      .send({
        passageId: 1,
        timeSpent: 5,
        answers: [{ questionId: 4, selectedOption: 0 }],
      });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        result: { id: 10, score: 10, correctCount: 1, totalCount: 1 },
        details: [{ questionId: 4, isCorrect: true }],
      },
    });
  });
  it("returns a recoverable conflict for replaced questions without saving results", async () => {
    const response = await request(makeApp(user))
      .post("/api/reading/submit")
      .send({
        passageId: 1,
        timeSpent: 5,
        answers: [{ questionId: 3, selectedOption: 0 }],
      });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CONFLICT");
    expect(createResult).not.toHaveBeenCalled();
    expect(createDetails).not.toHaveBeenCalled();
  });
  it("keeps incomplete-answer validation without saving results", async () => {
    await request(makeApp(user))
      .post("/api/reading/submit")
      .send({ passageId: 1, timeSpent: 5, answers: [] })
      .expect(400);
    expect(createResult).not.toHaveBeenCalled();
  });
});
