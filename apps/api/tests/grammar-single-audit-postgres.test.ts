import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.GRAMMAR_SINGLE_AUDIT_DB_TEST !== "1")(
  "Single Grammar audit on PostgreSQL",
  () => {
    it("audits API create/edit/delete and rolls back all content when audit insertion fails", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createGrammar, updateGrammar, deleteGrammar } =
        await import("../src/modules/grammar/grammar.service.js");
      const { default: publicRouter } =
        await import("../src/modules/grammar/grammar.routes.js");
      const { default: adminRouter } =
        await import("../src/modules/grammar/grammar-admin.routes.js");
      const { default: auditRouter } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const marker = randomUUID(),
        actorId = 19199;
      const data = {
        title: marker,
        pattern: marker,
        meaning: "Before",
        jlpt: 5,
        examples: [{ japanese: "例", reading: "れい", vietnamese: "Ví dụ" }],
      };
      function app(role?: "ADMIN" | "USER") {
        const a = express();
        a.use(express.json());
        a.use((req, _res, next) => {
          if (role) req.user = { id: actorId, role };
          next();
        });
        a.use("/grammar", publicRouter);
        a.use("/admin", adminRouter);
        a.use("/audit", auditRouter);
        a.use(errorHandler);
        return a;
      }
      try {
        await request(app()).post("/grammar").send(data).expect(401);
        await request(app("USER")).post("/grammar").send(data).expect(403);
        await request(app("ADMIN")).post("/grammar").send({}).expect(400);
        const created = await request(app("ADMIN"))
          .post("/grammar")
          .send(data)
          .expect(201);
        const id = created.body.grammar.id as number;
        expect(Object.keys(created.body.grammar)).toHaveLength(5);
        expect(created.body.grammar).toMatchObject({
          id,
          title: marker,
          pattern: marker,
          meaning: "Before",
          jlpt: 5,
        });
        let logs = await prisma.adminAuditLog.findMany({ where: { actorId } });
        expect(logs).toHaveLength(1);
        expect(logs[0].action).toBe("GRAMMAR_CREATE");
        expect(logs[0].changes).toMatchObject([
          {
            id,
            exampleCount: 1,
            after: { meaning: "Before", examples: [{ vietnamese: "Ví dụ" }] },
          },
        ]);
        const example = await prisma.grammarExample.findFirstOrThrow({
          where: { grammarId: id },
        });
        await request(app("ADMIN"))
          .patch(`/admin/${id}`)
          .send({
            meaning: "After",
            jlpt: null,
            examples: [
              {
                id: example.id,
                japanese: "新例",
                reading: example.reading,
                vietnamese: "Mới",
              },
            ],
          })
          .expect(200);
        logs = await prisma.adminAuditLog.findMany({
          where: { actorId, action: "GRAMMAR_UPDATE" },
        });
        expect(logs[0].changes).toMatchObject([
          {
            id,
            before: {
              meaning: "Before",
              jlpt: 5,
              examples: [{ japanese: "例", reading: "れい" }],
            },
            after: {
              meaning: "After",
              jlpt: null,
              examples: [
                { japanese: "新例", reading: null, vietnamese: "Mới" },
              ],
            },
          },
        ]);
        await request(app("ADMIN"))
          .patch(`/admin/${id}`)
          .send({
            examples: [{ id: 2147483647, japanese: "例", vietnamese: "No" }],
          })
          .expect(400);
        await request(app("ADMIN")).delete("/admin/2147483647").expect(404);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION grammar_single_audit_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19199 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER grammar_single_audit_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION grammar_single_audit_reject()`,
        );
        await expect(
          createGrammar({ ...data, title: marker + "failed" }, actorId),
        ).rejects.toThrow();
        expect(
          await prisma.grammar.count({ where: { title: marker + "failed" } }),
        ).toBe(0);
        await expect(
          updateGrammar(
            id,
            { meaning: "Must rollback", examples: [] },
            actorId,
          ),
        ).rejects.toThrow();
        expect(
          (await prisma.grammar.findUniqueOrThrow({ where: { id } })).meaning,
        ).toBe("After");
        expect(
          await prisma.grammarExample.count({ where: { grammarId: id } }),
        ).toBe(1);
        await expect(deleteGrammar(id, actorId)).rejects.toThrow();
        expect(await prisma.grammar.count({ where: { id } })).toBe(1);
        expect(
          await prisma.grammarExample.count({ where: { grammarId: id } }),
        ).toBe(1);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          2,
        );
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER grammar_single_audit_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION grammar_single_audit_reject()`,
        );
        await request(app("ADMIN")).delete(`/admin/${id}`).expect(204);
        expect(
          await prisma.grammarExample.count({ where: { grammarId: id } }),
        ).toBe(0);
        const history = await request(app("ADMIN"))
          .get("/audit")
          .query({ actorId, action: "GRAMMAR_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toMatchObject([
          {
            id,
            title: marker,
            exampleCount: 1,
            before: { meaning: "After", examples: [{ vietnamese: "Mới" }] },
          },
        ]);
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS grammar_single_audit_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS grammar_single_audit_reject()`,
        );
        await prisma.grammar.deleteMany({ where: { pattern: marker } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
