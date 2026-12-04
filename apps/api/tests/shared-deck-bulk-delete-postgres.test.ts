import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.SHARED_DECK_DELETE_DB_TEST !== "1")(
  "Shared deck bulk deletion on PostgreSQL",
  () => {
    it("excludes personal/owned decks, rejects stale reviews, and atomically cascades shared cards", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { default: router } =
        await import("../src/modules/flashcards/flashcards.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      function app(role?: "ADMIN" | "USER", id = 1) {
        const a = express();
        a.use(express.json());
        a.use((req, _res, next) => {
          if (role) req.user = { id, role };
          next();
        });
        a.use(router);
        a.use(errorHandler);
        return a;
      }
      const marker = randomUUID();
      const decks = [];
      let userId: number | undefined;
      try {
        const user = await prisma.user.create({
          data: {
            email: `${marker}@example.test`,
            passwordHash: "test",
            displayName: "Test",
          },
        });
        userId = user.id;
        for (const data of [
          { visibility: "SHARED", userId: null },
          { visibility: "SHARED", userId: null },
          { visibility: "PERSONAL", userId: user.id },
        ] as const)
          decks.push(
            await prisma.flashcardDeck.create({
              data: {
                ...data,
                name: marker,
                cards: { create: { front: "前", back: "Sau", position: 0 } },
              },
            }),
          );
        const ids = decks.slice(0, 2).map((d) => d.id);
        for (const path of [
          "/decks/bulk-delete/preview",
          "/decks/bulk-delete/apply",
        ]) {
          await request(app()).post(path).send({ ids }).expect(401);
          await request(app("USER")).post(path).send({ ids }).expect(403);
        }
        await request(app("USER"))
          .get("/decks/bulk-delete/catalog")
          .expect(403);
        const catalog = await request(app("ADMIN"))
          .get("/decks/bulk-delete/catalog")
          .query({ keyword: marker })
          .expect(200);
        expect(catalog.body.decks).toHaveLength(2);
        expect(catalog.body.decks.map((d: { id: number }) => d.id)).toEqual(
          expect.arrayContaining(ids),
        );
        const preview = (selected = ids) =>
          request(app("ADMIN"))
            .post("/decks/bulk-delete/preview")
            .send({ ids: selected });
        const apply = (token: string, selected = ids, actor = 1) =>
          request(app("ADMIN", actor))
            .post("/decks/bulk-delete/apply")
            .send({ ids: selected, token });
        for (const invalid of [
          [],
          [ids[0], ids[0]],
          [-1],
          ["1"],
          Array.from({ length: 21 }, (_, i) => i + 1),
        ])
          await preview(invalid as number[]).expect(400);
        for (const deck of decks.slice(2))
          await preview([ids[0], deck.id]).expect(409);
        const first = await preview().expect(200);
        expect(first.body.cardCount).toBe(2);
        await apply(first.body.token, ids, 2).expect(409);
        await apply(first.body.token, [ids[0]]).expect(409);
        await apply("0." + "a".repeat(64)).expect(409);
        await apply(first.body.token + ".extra").expect(409);
        await prisma.flashcard.updateMany({
          where: { deckId: ids[0] },
          data: { back: "Changed" },
        });
        await apply(first.body.token).expect(409);
        expect(
          await prisma.flashcardDeck.count({ where: { id: { in: ids } } }),
        ).toBe(2);
        const second = await preview().expect(200);
        await prisma.flashcardDeck.update({
          where: { id: ids[1] },
          data: { userId: user.id, visibility: "PERSONAL" },
        });
        await apply(second.body.token).expect(409);
        await prisma.flashcardDeck.update({
          where: { id: ids[1] },
          data: { userId: null, visibility: "SHARED" },
        });
        const third = await preview().expect(200);
        await prisma.flashcardDeck.update({
          where: { id: ids[1] },
          data: { visibility: "PERSONAL", userId: user.id },
        });
        await apply(third.body.token).expect(409);
        await prisma.flashcardDeck.update({
          where: { id: ids[1] },
          data: { visibility: "SHARED", userId: null },
        });
        const fresh = await preview().expect(200);
        const result = await apply(fresh.body.token).expect(200);
        expect(result.body.deletedCount).toBe(2);
        expect(
          await prisma.flashcard.count({ where: { deckId: { in: ids } } }),
        ).toBe(0);
        expect(
          await prisma.flashcardDeck.count({
            where: { id: { in: decks.slice(2).map((d) => d.id) } },
          }),
        ).toBe(1);
        expect(
          await prisma.flashcard.count({
            where: { deckId: { in: decks.slice(2).map((d) => d.id) } },
          }),
        ).toBe(1);
        await apply(fresh.body.token).expect(409);
      } finally {
        await prisma.flashcardDeck.deleteMany({
          where: { id: { in: decks.map((d) => d.id) } },
        });
        if (userId) await prisma.user.delete({ where: { id: userId } });
        await prisma.$disconnect();
      }
    });
  },
);
