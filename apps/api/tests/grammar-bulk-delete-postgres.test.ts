import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_DELETE_DB_TEST !== "1")(
  "Grammar bulk deletion on PostgreSQL",
  () => {
    it("checks access, validates selections, rejects changed snapshots and atomically cascades examples", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { default: router } =
        await import("../src/modules/grammar/grammar-admin.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      function app(role?: "USER" | "ADMIN", id = 1) {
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
      const rows = [];
      try {
        for (let i = 0; i < 2; i++)
          rows.push(
            await prisma.grammar.create({
              data: {
                title: "delete-test",
                pattern: "delete-test",
                meaning: "test",
                examples: {
                  create: { japanese: "例", english: "Ví dụ", position: 1 },
                },
              },
            }),
          );
        const ids = rows.map((row) => row.id);
        for (const path of ["/bulk-delete/preview", "/bulk-delete/apply"]) {
          await request(app()).post(path).send({ ids }).expect(401);
          await request(app("USER")).post(path).send({ ids }).expect(403);
        }
        for (const invalid of [
          [],
          [ids[0], ids[0]],
          Array.from({ length: 21 }, (_, i) => i + 1),
          [-1],
          ["1"],
        ])
          await request(app("ADMIN"))
            .post("/bulk-delete/preview")
            .send({ ids: invalid })
            .expect(400);
        const preview = await request(app("ADMIN"))
          .post("/bulk-delete/preview")
          .send({ ids })
          .expect(200);
        expect(preview.body.exampleCount).toBe(2);
        const apply = (token: string, selected = ids, actor = 1) =>
          request(app("ADMIN", actor))
            .post("/bulk-delete/apply")
            .send({ ids: selected, token });
        await apply(preview.body.token, ids, 2).expect(409);
        await apply(preview.body.token, [ids[0]]).expect(409);
        await apply("0." + "a".repeat(64)).expect(409);
        await prisma.grammarExample.updateMany({
          where: { grammarId: ids[0] },
          data: { english: "Changed" },
        });
        await apply(preview.body.token).expect(409);
        expect(await prisma.grammar.count({ where: { id: { in: ids } } })).toBe(
          2,
        );
        const fresh = await request(app("ADMIN"))
          .post("/bulk-delete/preview")
          .send({ ids })
          .expect(200);
        await prisma.grammar.update({
          where: { id: ids[1] },
          data: { title: "Changed" },
        });
        await apply(fresh.body.token).expect(409);
        const latest = await request(app("ADMIN"))
          .post("/bulk-delete/preview")
          .send({ ids })
          .expect(200);
        const result = await apply(latest.body.token).expect(200);
        expect(result.body.deletedCount).toBe(2);
        expect(
          await prisma.grammarExample.count({
            where: { grammarId: { in: ids } },
          }),
        ).toBe(0);
        await apply(latest.body.token).expect(409);
      } finally {
        await prisma.grammar.deleteMany({
          where: { id: { in: rows.map((row) => row.id) } },
        });
        await prisma.$disconnect();
      }
    });
  },
);
