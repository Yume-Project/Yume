import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.KANJI_SINGLE_AUDIT_DB_TEST !== "1")(
  "Single Kanji audit on PostgreSQL",
  () => {
    it("audits create/edit/delete, preserves API errors and words, and rolls back audit failures", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createKanji, updateKanji, deleteKanji } =
        await import("../src/modules/kanji/kanji.service.js");
      const { default: router } =
        await import("../src/modules/kanji/kanji.routes.js");
      const { default: auditRouter } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const actorId = 19200,
        marker = randomUUID();
      let id: number | undefined, wordId: number | undefined;
      const input = {
        character: "龘",
        jlpt: 5,
        strokeCount: 48,
        radical: "龍",
      };
      function app(role?: "ADMIN" | "USER") {
        const a = express();
        a.use(express.json());
        a.use((req, _res, next) => {
          if (role) req.user = { id: actorId, role };
          next();
        });
        a.use("/kanji", router);
        a.use("/audit", auditRouter);
        a.use(errorHandler);
        return a;
      }
      try {
        await request(app()).post("/kanji").send(input).expect(401);
        await request(app("USER")).post("/kanji").send(input).expect(403);
        await request(app("ADMIN")).post("/kanji").send({}).expect(400);
        const created = await request(app("ADMIN"))
          .post("/kanji")
          .send(input)
          .expect(201);
        id = created.body.kanji.id as number;
        expect(created.body.kanji).toMatchObject(input);
        await request(app("ADMIN")).post("/kanji").send(input).expect(409);
        await prisma.kanji.update({ where: { id }, data: { grade: 8 } });
        const word = await prisma.word.create({
          data: {
            text: marker,
            wordKanjis: { create: { kanjiId: id, position: 0 } },
          },
        });
        wordId = word.id;
        const next = { ...input, character: "龖", jlpt: 4, strokeCount: 32 };
        await request(app("ADMIN")).put(`/kanji/${id}`).send(next).expect(200);
        let logs = await prisma.adminAuditLog.findMany({
          where: { actorId },
          orderBy: { createdAt: "asc" },
        });
        expect(logs).toHaveLength(2);
        expect(logs[0].changes).toMatchObject([
          { id, kanjiAfter: { ...input, grade: null } },
        ]);
        expect(logs[1].changes).toMatchObject([
          {
            id,
            kanjiBefore: { ...input, grade: 8 },
            kanjiAfter: { ...next, grade: 8 },
          },
        ]);
        await request(app("ADMIN"))
          .put("/kanji/2147483647")
          .send(next)
          .expect(404);
        await request(app("ADMIN")).delete("/kanji/2147483647").expect(404);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION kanji_single_audit_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19200 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER kanji_single_audit_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION kanji_single_audit_reject()`,
        );
        await expect(createKanji(input, actorId)).rejects.toThrow();
        expect(
          await prisma.kanji.count({ where: { character: input.character } }),
        ).toBe(0);
        await expect(
          updateKanji(id, { ...next, jlpt: 3 }, actorId),
        ).rejects.toThrow();
        expect(
          (await prisma.kanji.findUniqueOrThrow({ where: { id } })).jlpt,
        ).toBe(4);
        await expect(deleteKanji(id, actorId)).rejects.toThrow();
        expect(await prisma.kanji.count({ where: { id } })).toBe(1);
        expect(await prisma.wordKanji.count({ where: { kanjiId: id } })).toBe(
          1,
        );
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER kanji_single_audit_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION kanji_single_audit_reject()`,
        );
        await request(app("ADMIN")).delete(`/kanji/${id}`).expect(204);
        expect(await prisma.wordKanji.count({ where: { kanjiId: id } })).toBe(
          0,
        );
        expect(
          await prisma.word.findUnique({ where: { id: word.id } }),
        ).not.toBeNull();
        const history = await request(app("ADMIN"))
          .get("/audit")
          .query({ actorId, action: "KANJI_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toMatchObject([
          {
            id,
            character: next.character,
            linkCount: 1,
            kanjiBefore: { ...next, grade: 8 },
          },
        ]);
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS kanji_single_audit_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS kanji_single_audit_reject()`,
        );
        if (wordId) await prisma.word.deleteMany({ where: { id: wordId } });
        if (id) await prisma.kanji.deleteMany({ where: { id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
