import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.KANJI_AUDIT_DB_TEST !== "1")(
  "Kanji audit on PostgreSQL",
  () => {
    it("audits classification and deletion and rolls back both when audit insertion fails", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateKanjiMetadata } =
        await import("../src/modules/kanji/kanji.service.js");
      const { previewKanjiDeletion, applyKanjiDeletion } =
        await import("../src/modules/kanji/kanji-bulk-delete.js");
      const { default: router } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const actorId = 19193,
        marker = randomUUID();
      const row = await prisma.kanji.create({
        data: { character: marker, jlpt: 5, grade: 8 },
      });
      const word = await prisma.word.create({
        data: {
          text: marker,
          wordKanjis: { create: { kanjiId: row.id, position: 0 } },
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
        await bulkUpdateKanjiMetadata(
          { field: "jlpt", items: [{ id: row.id, expected: 5 }], value: 4 },
          actorId,
        );
        await bulkUpdateKanjiMetadata(
          { field: "grade", items: [{ id: row.id, expected: 8 }], value: null },
          actorId,
        );
        const logs = await prisma.adminAuditLog.findMany({
          where: { actorId },
          orderBy: { createdAt: "asc" },
        });
        expect(logs).toHaveLength(2);
        expect(logs[0].changes).toEqual([
          { id: row.id, field: "jlpt", expected: 5, value: 4 },
        ]);
        expect(logs[1].changes).toEqual([
          { id: row.id, field: "grade", expected: 8, value: null },
        ]);
        await expect(
          bulkUpdateKanjiMetadata(
            { field: "jlpt", items: [{ id: row.id, expected: 5 }], value: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION kanji_audit_test_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19193 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER kanji_audit_test_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION kanji_audit_test_reject()`,
        );
        for (const input of [
          { field: "jlpt", items: [{ id: row.id, expected: 4 }], value: 3 },
          {
            field: "grade",
            items: [{ id: row.id, expected: null }],
            value: 10,
          },
        ] as const)
          await expect(
            bulkUpdateKanjiMetadata(
              { ...input, items: [...input.items] },
              actorId,
            ),
          ).rejects.toThrow();
        expect(
          await prisma.kanji.findUnique({ where: { id: row.id } }),
        ).toMatchObject({ jlpt: 4, grade: null });
        const preview = await previewKanjiDeletion(actorId, [row.id]);
        await expect(
          applyKanjiDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(await prisma.kanji.count({ where: { id: row.id } })).toBe(1);
        expect(
          await prisma.wordKanji.count({ where: { kanjiId: row.id } }),
        ).toBe(1);
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER kanji_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION kanji_audit_test_reject()`,
        );
        await applyKanjiDeletion(actorId, [row.id], preview.token);
        const history = await request(app)
          .get("/")
          .query({ actorId, action: "KANJI_BULK_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toEqual([
          { id: row.id, character: marker, linkCount: 1 },
        ]);
        const metadata = await request(app)
          .get("/")
          .query({ actorId, action: "KANJI_BULK_METADATA" })
          .expect(200);
        expect(metadata.body.total).toBe(2);
        expect(
          await prisma.word.findUnique({ where: { id: word.id } }),
        ).not.toBeNull();
        await expect(
          applyKanjiDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          3,
        );
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS kanji_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS kanji_audit_test_reject()`,
        );
        await prisma.word.deleteMany({ where: { id: word.id } });
        await prisma.kanji.deleteMany({ where: { id: row.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
