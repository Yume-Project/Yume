import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.READING_DELETE_DB_TEST !== "1")(
  "Reading bulk deletion on PostgreSQL",
  () => {
    it("protects saved results and answer details and rejects stale passage/question snapshots", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { default: router } =
        await import("../src/modules/reading/reading.routes.js");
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
      const passages = [];
      let userId: number | undefined;
      try {
        const user = await prisma.user.create({
          data: {
            email: `${marker}@example.test`,
            passwordHash: "test",
            displayName: "Test",
          },
        });
        userId = user.id;
        for (let i = 0; i < 2; i++)
          passages.push(
            await prisma.readingPassage.create({
              data: {
                title: marker + i,
                content: "本文",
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
            }),
          );
        const ids = passages.map((p) => p.id);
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
          questionCount: 1,
          resultCount: 0,
        });
        await apply(first.body.token, ids, 2).expect(409);
        await apply(first.body.token, [ids[0]]).expect(409);
        await apply("0." + "a".repeat(64)).expect(409);
        await apply(first.body.token + ".extra").expect(409);
        const result = await prisma.readingResult.create({
          data: {
            userId: user.id,
            passageId: ids[0],
            score: 100,
            correctCount: 1,
            totalCount: 1,
            timeSpent: 10,
            details: {
              create: {
                questionId: passages[0].questions[0].id,
                selectedOption: 0,
                isCorrect: true,
              },
            },
          },
        });
        await apply(first.body.token).expect(409);
        const blocked = await preview();
        expect(blocked.body.resultCount).toBe(1);
        await apply(blocked.body.token).expect(409);
        expect(
          await prisma.readingPassage.count({ where: { id: { in: ids } } }),
        ).toBe(2);
        expect(
          await prisma.readingResult.findUnique({ where: { id: result.id } }),
        ).not.toBeNull();
        expect(
          await prisma.readingResultDetail.count({
            where: { resultId: result.id },
          }),
        ).toBe(1);
        await prisma.readingResult.delete({ where: { id: result.id } });
        const fresh = await preview();
        await prisma.readingQuestion.update({
          where: { id: passages[0].questions[0].id },
          data: { correctIndex: 1 },
        });
        await apply(fresh.body.token).expect(409);
        const changed = await preview();
        await prisma.readingPassage.update({
          where: { id: ids[1] },
          data: { title: marker + "changed" },
        });
        await apply(changed.body.token).expect(409);
        const final = await preview();
        const applied = await apply(final.body.token).expect(200);
        expect(applied.body.deletedCount).toBe(2);
        expect(
          await prisma.readingQuestion.count({
            where: { passageId: { in: ids } },
          }),
        ).toBe(0);
        await apply(final.body.token).expect(409);
      } finally {
        await prisma.readingPassage.deleteMany({
          where: { id: { in: passages.map((p) => p.id) } },
        });
        if (userId) await prisma.user.delete({ where: { id: userId } });
        await prisma.$disconnect();
      }
    });
  },
);
