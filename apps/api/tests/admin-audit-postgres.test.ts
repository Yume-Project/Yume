import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.ADMIN_AUDIT_DB_TEST !== "1")(
  "Grammar administrative audit on PostgreSQL",
  () => {
    it("records successful actions, filters history, and rolls back content when auditing fails", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateGrammarJlpt } =
        await import("../src/modules/grammar/grammar.service.js");
      const { previewGrammarDeletion, applyGrammarDeletion } =
        await import("../src/modules/grammar/grammar-bulk-delete.js");
      const { default: router } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const marker = randomUUID(),
        actorId = 19191;
      function app(role?: "ADMIN" | "USER") {
        const a = express();
        a.use((req, _res, next) => {
          if (role) req.user = { id: actorId, role };
          next();
        });
        a.use(router);
        a.use(errorHandler);
        return a;
      }
      const row = await prisma.grammar.create({
        data: {
          title: marker,
          pattern: marker,
          meaning: "Test",
          jlpt: 5,
          examples: {
            create: { japanese: "例", english: "Ví dụ", position: 0 },
          },
        },
      });
      try {
        await request(app()).get("/").expect(401);
        await request(app("USER")).get("/").expect(403);
        for (const query of [
          { action: "BAD" },
          { actorId: "-1" },
          { from: "2026-02-30" },
          { from: "2026-12-05", to: "2026-12-01" },
          { page: "0" },
        ])
          await request(app("ADMIN")).get("/").query(query).expect(400);
        await bulkUpdateGrammarJlpt(
          { items: [{ id: row.id, expectedJlpt: 5 }], jlpt: 4 },
          actorId,
        );
        const logs = await prisma.adminAuditLog.findMany({
          where: { actorId },
        });
        expect(logs).toHaveLength(1);
        expect(logs[0].changes).toEqual([
          { id: row.id, expectedJlpt: 5, jlpt: 4 },
        ]);
        await expect(
          bulkUpdateGrammarJlpt(
            { items: [{ id: row.id, expectedJlpt: 5 }], jlpt: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          1,
        );
        // A database-side failure proves audit and catalog writes share one transaction.
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION audit_test_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19191 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER audit_test_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION audit_test_reject()`,
        );
        await expect(
          bulkUpdateGrammarJlpt(
            { items: [{ id: row.id, expectedJlpt: 4 }], jlpt: 3 },
            actorId,
          ),
        ).rejects.toThrow();
        expect(
          (await prisma.grammar.findUniqueOrThrow({ where: { id: row.id } }))
            .jlpt,
        ).toBe(4);
        const preview = await previewGrammarDeletion(actorId, [row.id]);
        await expect(
          applyGrammarDeletion(actorId, [row.id], preview.token),
        ).rejects.toThrow();
        expect(await prisma.grammar.count({ where: { id: row.id } })).toBe(1);
        expect(
          await prisma.grammarExample.count({ where: { grammarId: row.id } }),
        ).toBe(1);
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(`DROP FUNCTION audit_test_reject()`);
        await applyGrammarDeletion(actorId, [row.id], preview.token);
        const history = await request(app("ADMIN"))
          .get("/")
          .query({ actorId, action: "GRAMMAR_BULK_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toEqual([
          { id: row.id, title: marker, pattern: marker, exampleCount: 1 },
        ]);
        const day = new Date().toISOString().slice(0, 10);
        const all = await request(app("ADMIN"))
          .get("/")
          .query({ actorId, from: day, to: day })
          .expect(200);
        expect(all.body.total).toBe(2);
        await request(app("ADMIN"))
          .get("/")
          .query({ actorId, page: 2 })
          .expect(200)
          .expect((res) => expect(res.body.items).toEqual([]));
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS audit_test_reject()`,
        );
        await prisma.grammar.deleteMany({ where: { id: row.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
