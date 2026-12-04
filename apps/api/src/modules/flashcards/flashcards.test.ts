import express from "express";
import request from "supertest";
import type { AuthUser } from "../../types.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../../generated/prisma/client.js";

const {
  deckFindFirstMock,
  deckFindUniqueMock,
  deckCreateMock,
  cardFindFirstMock,
  cardFindManyMock,
  cardCreateMock,
  cardUpdateMock,
  cardDeleteMock,
  transactionMock,
  queryRawMock,
  deckFindManyMock,
} = vi.hoisted(() => ({
  deckFindFirstMock: vi.fn(),
  deckFindUniqueMock: vi.fn(),
  deckCreateMock: vi.fn(),
  cardFindFirstMock: vi.fn(),
  cardFindManyMock: vi.fn(),
  cardCreateMock: vi.fn(),
  cardUpdateMock: vi.fn(),
  cardDeleteMock: vi.fn(),
  transactionMock: vi.fn(),
  queryRawMock: vi.fn(),
  deckFindManyMock: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    flashcardDeck: {
      findFirst: deckFindFirstMock,
      findUnique: deckFindUniqueMock,
      create: deckCreateMock,
    },
    flashcard: {
      findFirst: cardFindFirstMock,
      findMany: cardFindManyMock,
      create: cardCreateMock,
      update: cardUpdateMock,
      delete: cardDeleteMock,
    },
    $transaction: transactionMock,
  },
}));

import flashcardRouter from "./flashcards.routes.js";
import { errorHandler } from "../../middleware/error.js";

import {
  createFlashcard,
  createFlashcardDeck,
  deleteFlashcard,
  updateFlashcard,
} from "./flashcards.service.js";

const personalDeck = {
  id: 7,
  userId: 42,
  visibility: "PERSONAL" as const,
};

const transactionClient = {
  flashcardDeck: { findUnique: deckFindUniqueMock },
  flashcard: {
    findFirst: cardFindFirstMock,
    findMany: cardFindManyMock,
    create: cardCreateMock,
    update: cardUpdateMock,
    delete: cardDeleteMock,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  transactionMock.mockImplementation(
    async (callback: (client: typeof transactionClient) => unknown) =>
      callback(transactionClient),
  );
  deckFindUniqueMock.mockResolvedValue(personalDeck);
});

describe("flashcard CRUD service", () => {
  it("creates a personal deck for the authenticated user", async () => {
    deckCreateMock.mockResolvedValue({
      id: 8,
      name: "My deck",
      description: "Practice",
      visibility: "PERSONAL",
      createdAt: new Date("2026-11-19T00:00:00.000Z"),
      updatedAt: new Date("2026-11-19T00:00:00.000Z"),
      _count: { cards: 0 },
    });

    await expect(
      createFlashcardDeck(42, { name: "My deck", description: "Practice" }),
    ).resolves.toMatchObject({
      id: 8,
      cardCount: 0,
      visibility: "PERSONAL",
    });
    expect(deckCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: 42,
          visibility: "PERSONAL",
          name: "My deck",
          description: "Practice",
        },
      }),
    );
  });

  it("appends a card after the current last position", async () => {
    cardFindFirstMock.mockResolvedValue({ position: 3 });
    cardCreateMock.mockResolvedValue({
      id: 11,
      front: "猫",
      back: "Mèo",
      position: 4,
      createdAt: new Date("2026-11-19T00:00:00.000Z"),
      updatedAt: new Date("2026-11-19T00:00:00.000Z"),
    });

    await expect(
      createFlashcard(42, 7, { front: "猫", back: "Mèo" }),
    ).resolves.toMatchObject({ id: 11, position: 4 });
    expect(cardCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { deckId: 7, front: "猫", back: "Mèo", position: 4 },
      }),
    );
  });

  it("retries card creation after a concurrent position conflict", async () => {
    const uniqueError = new Prisma.PrismaClientKnownRequestError(
      "Unique constraint failed",
      { code: "P2002", clientVersion: "test" },
    );
    transactionMock
      .mockRejectedValueOnce(uniqueError)
      .mockImplementationOnce(
        async (callback: (client: typeof transactionClient) => unknown) =>
          callback(transactionClient),
      );
    cardFindFirstMock.mockResolvedValue({ position: 3 });
    cardCreateMock.mockResolvedValue({
      id: 11,
      front: "猫",
      back: "Mèo",
      position: 4,
      createdAt: new Date("2026-11-19T00:00:00.000Z"),
      updatedAt: new Date("2026-11-19T00:00:00.000Z"),
    });

    await expect(
      createFlashcard(42, 7, { front: "猫", back: "Mèo" }),
    ).resolves.toMatchObject({ id: 11, position: 4 });
    expect(transactionMock).toHaveBeenCalledTimes(2);
  });

  it("rejects mutations against shared decks", async () => {
    deckFindUniqueMock.mockResolvedValue({
      id: 3,
      userId: null,
      visibility: "SHARED",
    });

    await expect(
      createFlashcard(42, 3, { front: "a", back: "b" }),
    ).rejects.toMatchObject({ status: 403 });
    expect(cardCreateMock).not.toHaveBeenCalled();
  });

  it("updates a card owned by the authenticated user", async () => {
    cardFindFirstMock.mockResolvedValue({ id: 12 });
    cardUpdateMock.mockResolvedValue({
      id: 12,
      front: "新しい表",
      back: "New back",
      position: 1,
      createdAt: new Date("2026-11-19T00:00:00.000Z"),
      updatedAt: new Date("2026-11-19T00:00:00.000Z"),
    });

    await expect(
      updateFlashcard(42, 7, 12, { front: "新しい表", back: "New back" }),
    ).resolves.toMatchObject({ id: 12, front: "新しい表" });
  });

  it("deletes a card and closes the position gap", async () => {
    cardFindFirstMock.mockResolvedValue({ id: 12, position: 2 });
    cardFindManyMock.mockResolvedValue([
      { id: 13, position: 3 },
      { id: 14, position: 4 },
    ]);

    await expect(deleteFlashcard(42, 7, 12)).resolves.toBeUndefined();
    expect(cardFindManyMock).toHaveBeenCalledWith({
      where: { deckId: 7, position: { gt: 2 } },
      select: { id: true, position: true },
      orderBy: [{ position: "asc" }, { id: "asc" }],
    });
    expect(cardDeleteMock).toHaveBeenCalledWith({ where: { id: 12 } });
    expect(cardUpdateMock).toHaveBeenNthCalledWith(1, {
      where: { id: 13 },
      data: { position: 2 },
    });
    expect(cardUpdateMock).toHaveBeenNthCalledWith(2, {
      where: { id: 14 },
      data: { position: 3 },
    });
  });
});

function makeApp(user?: AuthUser) {
  const app = express();
  app.use((req, _res, next) => {
    if (user) req.user = user;
    next();
  });
  app.use("/api/flashcards", flashcardRouter);
  app.use(errorHandler);
  return app;
}

describe("GET /api/flashcards/decks/quality", () => {
  const route = "/api/flashcards/decks/quality";
  const administrator = { id: 1, role: "ADMIN" } as const;

  it("requires an administrator and rejects unknown filters", async () => {
    await request(makeApp())
      .get(route)
      .query({ quality: "empty-deck" })
      .expect(401);
    await request(makeApp({ id: 2, role: "USER" }))
      .get(route)
      .query({ quality: "empty-deck" })
      .expect(403);
    await request(makeApp(administrator))
      .get(route)
      .query({ quality: "unknown" })
      .expect(400);
  });

  it("returns counts and hydrates only ownerless shared deck IDs", async () => {
    const createdAt = new Date("2026-11-19T00:00:00.000Z");
    queryRawMock.mockResolvedValueOnce([
      { total: 21, rows: [{ id: 1, qualityIssueCount: 2 }] },
    ]);
    deckFindManyMock.mockResolvedValueOnce([
      {
        id: 1,
        name: "Shared",
        description: null,
        visibility: "SHARED",
        createdAt,
        updatedAt: createdAt,
        _count: { cards: 4 },
      },
    ]);
    transactionMock.mockImplementationOnce((run) =>
      run({
        $queryRaw: queryRawMock,
        flashcardDeck: { findMany: deckFindManyMock },
      }),
    );

    const response = await request(makeApp(administrator))
      .get(route)
      .query({
        quality: "duplicate-card",
        page: 2,
        keyword: "Shared",
      })
      .expect(200);
    expect(response.body).toEqual({
      total: 21,
      page: 2,
      pageSize: 20,
      decks: [
        {
          id: 1,
          name: "Shared",
          description: null,
          visibility: "SHARED",
          createdAt: createdAt.toISOString(),
          updatedAt: createdAt.toISOString(),
          cardCount: 4,
          qualityIssueCount: 2,
        },
      ],
    });
    expect(deckFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [1] }, visibility: "SHARED", userId: null },
      }),
    );
  });
});
