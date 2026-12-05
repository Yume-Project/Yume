import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.WORD_SINGLE_AUDIT_DB_TEST !== "1")(
  "Single Vocabulary audit on PostgreSQL",
  () => {
    it("audits create/edit/delete snapshots, preserves responses/cascades, and rolls back audit failures", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createWord, updateWord, deleteWord } =
        await import("../src/modules/words/words.service.js");
      const { default: router } =
        await import("../src/modules/words/words.routes.js");
      const { default: auditRouter } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const actorId = 19201,
        marker = randomUUID();
      let id: number | undefined;
      const input = {
        text: marker,
        jlpt: 1,
        readings: [{ kana: "かな", isPrimary: true }],
        senses: [
          {
            partOfSpeech: ["noun"],
            position: 1,
            glosses: [
              { lang: "vi", text: "Trước" },
              { lang: "en", text: "Before" },
            ],
          },
        ],
      };
      const user = await prisma.user.create({
        data: {
          email: `${marker}@example.test`,
          passwordHash: "test",
          displayName: "Test",
        },
      });
      const kanji = await prisma.kanji.create({ data: { character: marker } });
      function app(role?: "ADMIN" | "USER") {
        const a = express();
        a.use(express.json());
        a.use((req, _res, next) => {
          if (role) req.user = { id: actorId, role };
          next();
        });
        a.use("/words", router);
        a.use("/audit", auditRouter);
        a.use(errorHandler);
        return a;
      }
      try {
        await request(app()).post("/words").send(input).expect(401);
        await request(app("USER")).post("/words").send(input).expect(403);
        await request(app("ADMIN")).post("/words").send({}).expect(400);
        const created = await request(app("ADMIN"))
          .post("/words")
          .send(input)
          .expect(201);
        id = created.body.word.id as number;
        expect(created.body.word).toMatchObject({
          text: marker,
          jlpt: 1,
          readings: [{ kana: "かな" }],
          senses: [{ glosses: [{ text: "Trước" }] }],
        });
        await prisma.wordKanji.create({
          data: { wordId: id, kanjiId: kanji.id, position: 0 },
        });
        await prisma.favoriteWord.create({
          data: { wordId: id, userId: user.id },
        });
        const next = {
          ...input,
          jlpt: null,
          readings: [{ kana: "つぎ", isPrimary: true }],
          senses: [
            {
              partOfSpeech: ["noun"],
              position: 1,
              glosses: [{ lang: "vi", text: "Sau" }],
            },
          ],
        };
        await request(app("ADMIN")).put(`/words/${id}`).send(next).expect(200);
        let logs = await prisma.adminAuditLog.findMany({
          where: { actorId },
          orderBy: { createdAt: "asc" },
        });
        expect(logs).toHaveLength(2);
        expect(logs[0].changes).toMatchObject([
          {
            id,
            wordAfter: {
              jlpt: 5,
              readings: input.readings,
              senses: input.senses,
            },
          },
        ]);
        expect(logs[1].changes).toMatchObject([
          {
            id,
            wordBefore: { jlpt: 5, senses: input.senses },
            wordAfter: {
              jlpt: null,
              readings: next.readings,
              senses: next.senses,
            },
          },
        ]);
        await request(app("ADMIN"))
          .put("/words/2147483647")
          .send(next)
          .expect(404);
        await request(app("ADMIN")).delete("/words/2147483647").expect(404);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION word_single_audit_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19201 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER word_single_audit_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION word_single_audit_reject()`,
        );
        await expect(
          createWord({ ...input, text: marker + "failed" }, actorId),
        ).rejects.toThrow();
        expect(
          await prisma.word.count({ where: { text: marker + "failed" } }),
        ).toBe(0);
        await expect(updateWord(id, input, actorId)).rejects.toThrow();
        expect(
          (await prisma.word.findUniqueOrThrow({ where: { id } })).jlpt,
        ).toBeNull();
        expect(
          (await prisma.reading.findFirstOrThrow({ where: { wordId: id } }))
            .kana,
        ).toBe("つぎ");
        await expect(deleteWord(id, actorId)).rejects.toThrow();
        expect(await prisma.word.count({ where: { id } })).toBe(1);
        expect(await prisma.favoriteWord.count({ where: { wordId: id } })).toBe(
          1,
        );
        expect(await prisma.wordKanji.count({ where: { wordId: id } })).toBe(1);
        expect(
          await prisma.gloss.count({ where: { sense: { wordId: id } } }),
        ).toBe(1);
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER word_single_audit_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION word_single_audit_reject()`,
        );
        await request(app("ADMIN")).delete(`/words/${id}`).expect(204);
        expect(await prisma.favoriteWord.count({ where: { wordId: id } })).toBe(
          0,
        );
        expect(await prisma.wordKanji.count({ where: { wordId: id } })).toBe(0);
        expect(
          await prisma.kanji.findUnique({ where: { id: kanji.id } }),
        ).not.toBeNull();
        const history = await request(app("ADMIN"))
          .get("/audit")
          .query({ actorId, action: "WORD_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toMatchObject([
          {
            id,
            text: marker,
            readingCount: 1,
            senseCount: 1,
            glossCount: 1,
            linkCount: 1,
            favoriteCount: 1,
            wordBefore: {
              jlpt: null,
              readings: next.readings,
              senses: next.senses,
            },
          },
        ]);
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS word_single_audit_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS word_single_audit_reject()`,
        );
        await prisma.word.deleteMany({
          where: { text: { startsWith: marker } },
        });
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.kanji.delete({ where: { id: kanji.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
