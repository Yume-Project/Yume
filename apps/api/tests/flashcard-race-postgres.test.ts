import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.FLASHCARD_RACE_DB_TEST !== "1")(
  "flashcard mutations on PostgreSQL",
  () => {
    it("keeps contiguous positions during overlapping deletes and appends, including a large tail", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createFlashcard, deleteFlashcard } =
        await import("../src/modules/flashcards/flashcards.service.js");
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          displayName: "Cards",
          passwordHash: "fixture",
        },
      });
      try {
        const deck = await prisma.flashcardDeck.create({
          data: {
            userId: user.id,
            name: "Large deck",
            cards: {
              createMany: {
                data: Array.from({ length: 1000 }, (_, i) => ({
                  front: `Card ${i + 1}`,
                  back: "Answer",
                  position: i + 1,
                })),
              },
            },
          },
        });
        const initial = await prisma.flashcard.findMany({
          where: { deckId: deck.id },
          orderBy: { position: "asc" },
        });
        const started = performance.now();
        await Promise.all([
          deleteFlashcard(user.id, deck.id, initial[0].id),
          deleteFlashcard(user.id, deck.id, initial[1].id),
          createFlashcard(user.id, deck.id, {
            front: "Appended",
            back: "Answer",
          }),
        ]);
        const cards = await prisma.flashcard.findMany({
          where: { deckId: deck.id },
          orderBy: { position: "asc" },
        });
        expect(cards.map((card) => card.position)).toEqual(
          Array.from({ length: 999 }, (_, i) => i + 1),
        );
        expect(cards.map((card) => card.front)).toEqual([
          ...initial.slice(2).map((card) => card.front),
          "Appended",
        ]);
        expect(cards.every((card) => card.position > 0)).toBe(true);
        console.info(
          `Concurrent large-deck mutations: ${Math.round(performance.now() - started)} ms`,
        );
        await expect(
          deleteFlashcard(user.id, deck.id, initial[0].id),
        ).rejects.toMatchObject({ status: 404 });
        expect(
          await prisma.flashcard.count({ where: { deckId: deck.id } }),
        ).toBe(999);
      } finally {
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
      }
    });
    it("rejects another user's mutation and keeps the deck intact", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { deleteFlashcard } =
        await import("../src/modules/flashcards/flashcards.service.js");
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          displayName: "Cards",
          passwordHash: "fixture",
        },
      });
      try {
        const deck = await prisma.flashcardDeck.create({
          data: {
            userId: user.id,
            name: "Private",
            cards: { create: { front: "Front", back: "Back", position: 1 } },
          },
          include: { cards: true },
        });
        await expect(
          deleteFlashcard(user.id + 1, deck.id, deck.cards[0].id),
        ).rejects.toMatchObject({ status: 403 });
        expect(
          await prisma.flashcard.findMany({ where: { deckId: deck.id } }),
        ).toEqual(deck.cards);
      } finally {
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
      }
    });
  },
);
