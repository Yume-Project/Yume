import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.WORD_AUDIT_DB_TEST !== "1")(
  "Vocabulary audit on PostgreSQL",
  () => {
    it("records displayed JLPT and deletion counts, protects favorites, and rolls back audit failures", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateWordJlpt } =
        await import("../src/modules/words/words.service.js");
      const { previewWordDeletion, applyWordDeletion } =
        await import("../src/modules/words/word-bulk-delete.js");
      const { default: router } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const actorId = 19195,
        marker = randomUUID();
      const user = await prisma.user.create({
        data: {
          email: `${marker}@example.test`,
          passwordHash: "test",
          displayName: "Test",
        },
      });
      const kanji = await prisma.kanji.create({ data: { character: marker } });
      const row = await prisma.word.create({
        data: {
          text: marker,
          jlpt: 1,
          readings: { create: { kana: "かな", isPrimary: true } },
          senses: {
            create: {
              partOfSpeech: ["noun"],
              position: 0,
              glosses: { create: { text: "Nghĩa", lang: "vi" } },
            },
          },
          wordKanjis: { create: { kanjiId: kanji.id, position: 0 } },
        },
      });
      const app = express();
      app.use((req, _res, next) => {
        req.user = { id: actorId, role: "ADMIN" };
        next();
      });
      app.use(router);
      app.use(errorHandler);
      try {
        await bulkUpdateWordJlpt(
          { items: [{ id: row.id, expectedJlpt: 5 }], jlpt: 4 },
          actorId,
        );
        expect(
          (await prisma.word.findUniqueOrThrow({ where: { id: row.id } })).jlpt,
        ).toBe(2);
        await bulkUpdateWordJlpt(
          { items: [{ id: row.id, expectedJlpt: 4 }], jlpt: null },
          actorId,
        );
        const logs = await prisma.adminAuditLog.findMany({
          where: { actorId },
          orderBy: { createdAt: "asc" },
        });
        expect(logs).toHaveLength(2);
        expect(logs[0].changes).toEqual([
          { id: row.id, expectedJlpt: 5, jlpt: 4 },
        ]);
        expect(logs[1].changes).toEqual([
          { id: row.id, expectedJlpt: 4, jlpt: null },
        ]);
        await expect(
          bulkUpdateWordJlpt(
            { items: [{ id: row.id, expectedJlpt: 4 }], jlpt: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        const review = await previewWordDeletion(actorId, [row.id]);
        await prisma.favoriteWord.create({
          data: { userId: user.id, wordId: row.id },
        });
        await expect(
          applyWordDeletion(actorId, [row.id], review.token),
        ).rejects.toThrow();
        const protectedReview = await previewWordDeletion(actorId, [row.id]);
        await expect(
          applyWordDeletion(actorId, [row.id], protectedReview.token),
        ).rejects.toThrow();
        expect(
          await prisma.favoriteWord.count({ where: { wordId: row.id } }),
        ).toBe(1);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.favoriteWord.deleteMany({ where: { userId: user.id } });
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION word_audit_test_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19195 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER word_audit_test_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION word_audit_test_reject()`,
        );
        await expect(
          bulkUpdateWordJlpt(
            { items: [{ id: row.id, expectedJlpt: null }], jlpt: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        expect(
          (await prisma.word.findUniqueOrThrow({ where: { id: row.id } })).jlpt,
        ).toBeNull();
        const preview = await previewWordDeletion(actorId, [row.id]);
        await expect(
          applyWordDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(await prisma.word.count({ where: { id: row.id } })).toBe(1);
        expect(await prisma.reading.count({ where: { wordId: row.id } })).toBe(
          1,
        );
        expect(await prisma.sense.count({ where: { wordId: row.id } })).toBe(1);
        expect(
          await prisma.gloss.count({ where: { sense: { wordId: row.id } } }),
        ).toBe(1);
        expect(
          await prisma.wordKanji.count({ where: { wordId: row.id } }),
        ).toBe(1);
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER word_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION word_audit_test_reject()`,
        );
        await applyWordDeletion(actorId, [row.id], preview.token);
        const history = await request(app)
          .get("/")
          .query({ actorId, action: "WORD_BULK_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toEqual([
          {
            id: row.id,
            text: marker,
            readingCount: 1,
            senseCount: 1,
            glossCount: 1,
            linkCount: 1,
          },
        ]);
        const metadata = await request(app)
          .get("/")
          .query({ actorId, action: "WORD_BULK_JLPT" })
          .expect(200);
        expect(metadata.body.total).toBe(2);
        expect(
          await prisma.kanji.findUnique({ where: { id: kanji.id } }),
        ).not.toBeNull();
        await expect(
          applyWordDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          3,
        );
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS word_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS word_audit_test_reject()`,
        );
        await prisma.word.deleteMany({ where: { id: row.id } });
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.kanji.delete({ where: { id: kanji.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
