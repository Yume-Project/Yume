import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FlashcardQualityFilter } from "@app/shared";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Shared Flashcard quality on PostgreSQL",
  () => {
    it("excludes personal decks and counts incomplete cards and duplicate pairs", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { listSharedDeckQuality } =
        await import("../src/modules/flashcards/flashcards.service.js");
      const marker = randomUUID();
      const email = `${marker}@example.test`;
      const updatedAt = new Date("2026-01-01T00:00:00Z");
      const pair = { front: "日", back: "Ngày" };
      try {
        const user = await prisma.user.create({
          data: {
            email,
            passwordHash: "fixture",
            displayName: "Flashcard quality test",
          },
        });
        const [empty, incomplete, duplicate, other] = await prisma.$transaction(
          [
            prisma.flashcardDeck.create({
              data: { name: marker + "empty", visibility: "SHARED", updatedAt },
            }),
            prisma.flashcardDeck.create({
              data: {
                name: marker + "incomplete",
                visibility: "SHARED",
                updatedAt,
                cards: {
                  create: [
                    { front: "", back: "Một", position: 1 },
                    { front: "語", back: " \n\u3000", position: 2 },
                    { front: "", back: "Một", position: 3 },
                  ],
                },
              },
            }),
            prisma.flashcardDeck.create({
              data: {
                name: "Duplicate",
                description: marker + " description",
                visibility: "SHARED",
                updatedAt,
                cards: {
                  create: [
                    { ...pair, position: 1 },
                    { front: " 日\u3000", back: "Ngày ", position: 2 },
                    { ...pair, position: 3 },
                    { front: "日", back: "Mặt trời", position: 4 },
                    { front: "日", back: "ngày", position: 5 },
                  ],
                },
              },
            }),
            prisma.flashcardDeck.create({
              data: {
                name: marker + "complete",
                visibility: "SHARED",
                updatedAt,
                cards: { create: { ...pair, position: 1 } },
              },
            }),
            prisma.flashcardDeck.create({
              data: {
                name: marker + "personal",
                visibility: "PERSONAL",
                userId: user.id,
                updatedAt,
              },
            }),
          ],
        );

        await expect(
          prisma.flashcardDeck.create({
            data: {
              name: marker + "owned-shared",
              visibility: "SHARED",
              userId: user.id,
            },
          }),
        ).rejects.toThrow("flashcard_decks_visibility_owner_check");
        await expect(
          prisma.flashcardDeck.create({
            data: {
              name: marker + "ownerless-personal",
              visibility: "PERSONAL",
            },
          }),
        ).rejects.toThrow("flashcard_decks_visibility_owner_check");

        const cases = [
          ["empty-deck", empty.id, 1, 0],
          ["incomplete-card", incomplete.id, 3, 3],
          ["duplicate-card", duplicate.id, 1, 5],
        ] as const satisfies readonly [
          FlashcardQualityFilter,
          number,
          number,
          number,
        ][];
        for (const [quality, id, qualityIssueCount, cardCount] of cases) {
          const result = await listSharedDeckQuality({
            keyword: marker.toUpperCase(),
            page: 1,
            quality,
          });
          expect(result.total).toBe(1);
          expect(result.decks).toMatchObject([
            { id, qualityIssueCount, cardCount, visibility: "SHARED" },
          ]);
          expect(result.decks[0]).not.toHaveProperty("cards");
          expect(result.decks[0]).not.toHaveProperty("userId");
        }

        expect(
          await listSharedDeckQuality({
            keyword: other.name,
            page: 1,
            quality: "duplicate-card",
          }),
        ).toMatchObject({ total: 0, decks: [] });
        expect(
          await listSharedDeckQuality({
            keyword: marker,
            page: 2,
            quality: "empty-deck",
          }),
        ).toMatchObject({ total: 1, decks: [], page: 2, pageSize: 20 });
        expect(
          await listSharedDeckQuality({
            keyword: "%",
            page: 1,
            quality: "empty-deck",
          }),
        ).toMatchObject({ total: 0, decks: [] });
      } finally {
        try {
          await prisma.flashcardDeck.deleteMany({
            where: {
              OR: [
                { name: { startsWith: marker } },
                { description: { startsWith: marker } },
              ],
            },
          });
          await prisma.user.deleteMany({ where: { email } });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
