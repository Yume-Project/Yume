import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.READING_AUDIT_DB_TEST !== "1")(
  "Reading audit on PostgreSQL",
  () => {
    it("audits JLPT/deletion, protects results, and rolls back audit failures", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateReadingJlpt } =
        await import("../src/modules/reading/reading.service.js");
      const { previewReadingDeletion, applyReadingDeletion } =
        await import("../src/modules/reading/reading-bulk-delete.js");
      const { default: router } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const actorId = 19197,
        marker = randomUUID();
      const user = await prisma.user.create({
        data: {
          email: `${marker}@example.test`,
          passwordHash: "test",
          displayName: "Test",
        },
      });
      const row = await prisma.readingPassage.create({
        data: {
          title: marker,
          content: "本文",
          jlpt: 5,
          questions: {
            create: {
              question: "Question",
              options: ["A", "B", "C", "D"],
              correctIndex: 0,
              position: 0,
            },
          },
        },
        include: { questions: true },
      });
      const app = express();
      app.use((req, _res, next) => {
        req.user = { id: actorId, role: "ADMIN" };
        next();
      });
      app.use(router);
      app.use(errorHandler);
      try {
        await bulkUpdateReadingJlpt(
          { items: [{ id: row.id, expectedJlpt: 5 }], jlpt: 4 },
          actorId,
        );
        await bulkUpdateReadingJlpt(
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
          bulkUpdateReadingJlpt(
            { items: [{ id: row.id, expectedJlpt: 4 }], jlpt: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        const review = await previewReadingDeletion(actorId, [row.id]);
        const saved = await prisma.readingResult.create({
          data: {
            userId: user.id,
            passageId: row.id,
            score: 100,
            correctCount: 1,
            totalCount: 1,
            timeSpent: 10,
            details: {
              create: {
                questionId: row.questions[0].id,
                selectedOption: 0,
                isCorrect: true,
              },
            },
          },
        });
        await expect(
          applyReadingDeletion(actorId, [row.id], review.token),
        ).rejects.toThrow();
        const protectedReview = await previewReadingDeletion(actorId, [row.id]);
        await expect(
          applyReadingDeletion(actorId, [row.id], protectedReview.token),
        ).rejects.toThrow();
        expect(
          await prisma.readingResult.count({ where: { id: saved.id } }),
        ).toBe(1);
        expect(
          await prisma.readingResultDetail.count({
            where: { resultId: saved.id },
          }),
        ).toBe(1);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.readingResult.delete({ where: { id: saved.id } });
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION reading_audit_test_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19197 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER reading_audit_test_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION reading_audit_test_reject()`,
        );
        await expect(
          bulkUpdateReadingJlpt(
            { items: [{ id: row.id, expectedJlpt: null }], jlpt: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        expect(
          (
            await prisma.readingPassage.findUniqueOrThrow({
              where: { id: row.id },
            })
          ).jlpt,
        ).toBeNull();
        const preview = await previewReadingDeletion(actorId, [row.id]);
        await expect(
          applyReadingDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(
          await prisma.readingPassage.count({ where: { id: row.id } }),
        ).toBe(1);
        expect(
          await prisma.readingQuestion.count({ where: { passageId: row.id } }),
        ).toBe(1);
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER reading_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION reading_audit_test_reject()`,
        );
        await applyReadingDeletion(actorId, [row.id], preview.token);
        const history = await request(app)
          .get("/")
          .query({ actorId, action: "READING_BULK_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toEqual([
          { id: row.id, title: marker, questionCount: 1 },
        ]);
        const metadata = await request(app)
          .get("/")
          .query({ actorId, action: "READING_BULK_JLPT" })
          .expect(200);
        expect(metadata.body.total).toBe(2);
        await expect(
          applyReadingDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          3,
        );
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS reading_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS reading_audit_test_reject()`,
        );
        await prisma.readingPassage.deleteMany({ where: { id: row.id } });
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
