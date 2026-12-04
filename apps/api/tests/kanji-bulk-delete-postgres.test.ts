import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.KANJI_DELETE_DB_TEST !== "1")(
  "Kanji bulk deletion on PostgreSQL",
  () => {
    it("rejects invalid and stale previews, deletes links atomically, and preserves words", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { default: router } =
        await import("../src/modules/kanji/kanji.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      function app(role?: "ADMIN" | "USER", id = 1) {
        const instance = express();
        instance.use(express.json());
        instance.use((req, _res, next) => {
          if (role) req.user = { id, role };
          next();
        });
        instance.use(router);
        instance.use(errorHandler);
        return instance;
      }
      const marker = randomUUID();
      const rows = [];
      let wordId: number | undefined;
      try {
        for (let i = 0; i < 2; i++)
          rows.push(
            await prisma.kanji.create({
              data: { character: `試${marker}${i}` },
            }),
          );
        const ids = rows.map((row) => row.id);
        const word = await prisma.word.create({
          data: {
            text: marker,
            wordKanjis: {
              create: ids.map((kanjiId, position) => ({ kanjiId, position })),
            },
          },
        });
        wordId = word.id;
        for (const path of ["/bulk-delete/preview", "/bulk-delete/apply"]) {
          await request(app()).post(path).send({ ids }).expect(401);
          await request(app("USER")).post(path).send({ ids }).expect(403);
        }
        for (const invalid of [
          [],
          [ids[0], ids[0]],
          [-1],
          ["1"],
          Array.from({ length: 21 }, (_, i) => i + 1),
          [2147483648],
        ])
          await request(app("ADMIN"))
            .post("/bulk-delete/preview")
            .send({ ids: invalid })
            .expect(400);
        const preview = () =>
          request(app("ADMIN"))
            .post("/bulk-delete/preview")
            .send({ ids })
            .expect(200);
        const apply = (token: string, selected = ids, actor = 1) =>
          request(app("ADMIN", actor))
            .post("/bulk-delete/apply")
            .send({ ids: selected, token });
        const first = await preview();
        expect(first.body.linkCount).toBe(2);
        await apply(first.body.token, ids, 2).expect(409);
        await apply(first.body.token, [ids[0]]).expect(409);
        await apply("0." + "a".repeat(64)).expect(409);
        await apply(first.body.token + ".extra").expect(409);
        await prisma.wordKanji.update({
          where: { wordId_position: { wordId: word.id, position: 0 } },
          data: { kanjiId: ids[1] },
        });
        await apply(first.body.token).expect(409);
        expect(await prisma.kanji.count({ where: { id: { in: ids } } })).toBe(
          2,
        );
        const second = await preview();
        await prisma.kanji.update({
          where: { id: ids[0] },
          data: { grade: 1 },
        });
        await apply(second.body.token).expect(409);
        const fresh = await preview();
        const result = await apply(fresh.body.token).expect(200);
        expect(result.body.deletedCount).toBe(2);
        expect(
          await prisma.wordKanji.count({ where: { wordId: word.id } }),
        ).toBe(0);
        expect(
          await prisma.word.findUnique({ where: { id: word.id } }),
        ).not.toBeNull();
        await apply(fresh.body.token).expect(409);
      } finally {
        if (wordId) await prisma.word.delete({ where: { id: wordId } });
        await prisma.kanji.deleteMany({
          where: { id: { in: rows.map((row) => row.id) } },
        });
        await prisma.$disconnect();
      }
    });
  },
);
