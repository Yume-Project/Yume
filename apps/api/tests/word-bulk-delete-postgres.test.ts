import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.WORD_DELETE_DB_TEST !== "1")(
  "Vocabulary bulk deletion on PostgreSQL",
  () => {
    it("protects favorites, rejects stale dependencies, and cascades only reviewed vocabulary data", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { default: router } =
        await import("../src/modules/words/words.routes.js");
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
      const words = [];
      let userId: number | undefined;
      let kanjiId: number | undefined;
      try {
        const user = await prisma.user.create({
          data: {
            email: `${marker}@example.test`,
            passwordHash: "test",
            displayName: "Test",
          },
        });
        userId = user.id;
        const kanji = await prisma.kanji.create({
          data: { character: marker },
        });
        kanjiId = kanji.id;
        for (let i = 0; i < 2; i++)
          words.push(
            await prisma.word.create({
              data: {
                text: marker + i,
                readings: { create: { kana: "かな", isPrimary: true } },
                senses: {
                  create: {
                    partOfSpeech: ["noun"],
                    position: 0,
                    glosses: { create: { lang: "vi", text: "Nghĩa" } },
                  },
                },
                wordKanjis: { create: { kanjiId: kanji.id, position: 0 } },
              },
            }),
          );
        const ids = words.map((w) => w.id);
        for (const path of ["/bulk-delete/preview", "/bulk-delete/apply"]) {
          await request(app()).post(path).send({ ids }).expect(401);
          await request(app("USER")).post(path).send({ ids }).expect(403);
        }
        const preview = () =>
          request(app("ADMIN"))
            .post("/bulk-delete/preview")
            .send({ ids })
            .expect(200);
        const apply = (token: string, selected = ids, actor = 1) =>
          request(app("ADMIN", actor))
            .post("/bulk-delete/apply")
            .send({ ids: selected, token });
        for (const invalid of [
          [],
          [ids[0], ids[0]],
          [-1],
          ["1"],
          Array.from({ length: 21 }, (_, i) => i + 1),
        ])
          await request(app("ADMIN"))
            .post("/bulk-delete/preview")
            .send({ ids: invalid })
            .expect(400);
        const first = await preview();
        expect(first.body.items[0]).toMatchObject({
          readingCount: 1,
          senseCount: 1,
          glossCount: 1,
          linkCount: 1,
          favoriteCount: 0,
        });
        await apply(first.body.token, ids, 2).expect(409);
        await apply(first.body.token, [ids[0]]).expect(409);
        await apply("0." + "a".repeat(64)).expect(409);
        await apply(first.body.token + ".extra").expect(409);
        await prisma.favoriteWord.create({
          data: { userId: user.id, wordId: ids[0] },
        });
        await apply(first.body.token).expect(409);
        const blocked = await preview();
        expect(blocked.body.favoriteCount).toBe(1);
        await apply(blocked.body.token).expect(409);
        expect(await prisma.word.count({ where: { id: { in: ids } } })).toBe(2);
        expect(
          await prisma.favoriteWord.count({ where: { wordId: { in: ids } } }),
        ).toBe(1);
        await prisma.favoriteWord.deleteMany({ where: { userId: user.id } });
        const fresh = await preview();
        await prisma.gloss.updateMany({
          where: { sense: { wordId: ids[0] } },
          data: { text: "Changed" },
        });
        await apply(fresh.body.token).expect(409);
        const changed = await preview();
        await prisma.word.update({
          where: { id: ids[1] },
          data: { text: marker + "changed" },
        });
        await apply(changed.body.token).expect(409);
        const final = await preview();
        const result = await apply(final.body.token).expect(200);
        expect(result.body.deletedCount).toBe(2);
        expect(
          await prisma.reading.count({ where: { wordId: { in: ids } } }),
        ).toBe(0);
        expect(
          await prisma.sense.count({ where: { wordId: { in: ids } } }),
        ).toBe(0);
        expect(
          await prisma.wordKanji.count({ where: { wordId: { in: ids } } }),
        ).toBe(0);
        expect(
          await prisma.kanji.findUnique({ where: { id: kanji.id } }),
        ).not.toBeNull();
        await apply(final.body.token).expect(409);
      } finally {
        await prisma.word.deleteMany({
          where: { id: { in: words.map((w) => w.id) } },
        });
        if (userId) await prisma.user.delete({ where: { id: userId } });
        if (kanjiId) await prisma.kanji.delete({ where: { id: kanjiId } });
        await prisma.$disconnect();
      }
    });
  },
);
