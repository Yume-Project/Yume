import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Reading bulk JLPT on PostgreSQL",
  () => {
    it("sets and clears JLPT atomically while preserving quiz and learner data", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateReadingJlpt: auditedUpdate } =
        await import("../src/modules/reading/reading.service.js");
      const bulkUpdateReadingJlpt = (
        input: Parameters<typeof auditedUpdate>[0],
      ) => auditedUpdate(input, 19196);
      const marker = randomUUID();
      const email = `${marker}@example.test`;
      try {
        const user = await prisma.user.create({
          data: { email, passwordHash: "fixture", displayName: "Reading test" },
        });
        const passage = await prisma.readingPassage.create({
          data: {
            title: marker,
            jlpt: 5,
            content: "日本語です。",
            translation: "Tiếng Nhật.",
            questions: {
              create: {
                question: "何語？",
                options: ["日本語", "英語", "中国語", "韓国語"],
                correctIndex: 0,
                position: 1,
              },
            },
          },
          include: { questions: true },
        });
        const question = passage.questions[0];
        const result = await prisma.readingResult.create({
          data: {
            userId: user.id,
            passageId: passage.id,
            score: 100,
            correctCount: 1,
            totalCount: 1,
            timeSpent: 4,
            details: {
              create: {
                questionId: question.id,
                selectedOption: 0,
                isCorrect: true,
              },
            },
          },
          include: { details: true },
        });

        const items = [{ id: passage.id, expectedJlpt: 5 }];
        const read = () =>
          prisma.readingPassage.findUniqueOrThrow({
            where: { id: passage.id },
            select: {
              jlpt: true,
              content: true,
              translation: true,
              questions: true,
            },
          });
        await expect(
          bulkUpdateReadingJlpt({
            items: [...items, { id: -1, expectedJlpt: 5 }],
            jlpt: null,
          }),
        ).rejects.toMatchObject({ status: 409 });
        expect((await read()).jlpt).toBe(5);

        const competing = await Promise.allSettled([
          bulkUpdateReadingJlpt({ items, jlpt: null }),
          bulkUpdateReadingJlpt({ items, jlpt: null }),
        ]);
        expect(
          competing.filter(({ status }) => status === "fulfilled"),
        ).toHaveLength(1);
        expect(
          competing.find(({ status }) => status === "rejected"),
        ).toMatchObject({ reason: { status: 409 } });

        await expect(
          bulkUpdateReadingJlpt({
            items: [{ id: passage.id, expectedJlpt: null }],
            jlpt: 1,
          }),
        ).resolves.toEqual({ matchedCount: 1 });
        expect(await read()).toEqual({
          jlpt: 1,
          content: passage.content,
          translation: passage.translation,
          questions: passage.questions,
        });
        expect(
          await prisma.readingResult.findUnique({
            where: { id: result.id },
            include: { details: true },
          }),
        ).toEqual(result);
      } finally {
        try {
          await prisma.readingPassage.deleteMany({ where: { title: marker } });
          await prisma.user.deleteMany({ where: { email } });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Reading quality filters on PostgreSQL",
  () => {
    it("selects blank translations and malformed quizzes without exposing answers", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { listAdminReadingPassages } =
        await import("../src/modules/reading/reading.service.js");
      const prefix = randomUUID();
      const question = {
        question: "何語？",
        options: ["日本語", "英語", "韓国語", "中国語"],
        correctIndex: 0,
        position: 1,
      };
      try {
        const [noQuiz, blank, broken, duplicate, healthy] =
          await prisma.$transaction([
            prisma.readingPassage.create({
              data: { title: prefix + "A", jlpt: 4, content: "文章" },
            }),
            prisma.readingPassage.create({
              data: {
                title: prefix + "B",
                jlpt: 4,
                content: "文章",
                translation: " \t\u3000",
                questions: { create: question },
              },
            }),
            prisma.readingPassage.create({
              data: {
                title: prefix + "C",
                jlpt: 4,
                content: "文章",
                translation: "Bản dịch",
                questions: {
                  create: [
                    { ...question, options: ["甲", "乙"], correctIndex: 2 },
                    { ...question, correctIndex: -1, position: 2 },
                  ],
                },
              },
            }),
            prisma.readingPassage.create({
              data: {
                title: prefix + "D",
                jlpt: 4,
                content: "文章",
                translation: "Bản dịch",
                questions: {
                  create: {
                    ...question,
                    options: ["日本語", " 日本語\u3000", "韓国語", "中国語"],
                  },
                },
              },
            }),
            prisma.readingPassage.create({
              data: {
                title: prefix + "E",
                jlpt: 5,
                content: "文章",
                translation: "Bản dịch",
                questions: { create: { ...question, correctIndex: 3 } },
              },
            }),
          ]);

        const cases = [
          ["missing-translation", [noQuiz.id, blank.id], [1, 1]],
          ["missing-questions", [noQuiz.id], [1]],
          ["invalid-answer-index", [broken.id], [2]],
          ["duplicate-answer-options", [duplicate.id], [1]],
        ] as const;
        // The disposable database may contain unrelated fixtures from other tests.
        const fixtureIds = new Set([
          noQuiz.id,
          blank.id,
          broken.id,
          duplicate.id,
          healthy.id,
        ]);
        for (const [quality, ids, counts] of cases) {
          const result = await listAdminReadingPassages({
            page: 1,
            jlpt: 4,
            quality,
          });
          const fixtures = result.passages.filter(({ id }) =>
            fixtureIds.has(id),
          );
          expect(fixtures.map(({ id }) => id)).toEqual(ids);
          expect(fixtures).toEqual(
            ids.map((id, index) => ({
              id,
              title: expect.stringContaining(prefix),
              jlpt: 4,
              excerpt: "文章",
              qualityIssueCount: counts[index],
            })),
          );
        }

        const filtered = await listAdminReadingPassages({
          page: 1,
          jlpt: 5,
          quality: "invalid-answer-index",
        });
        expect(filtered.passages.some(({ id }) => fixtureIds.has(id))).toBe(
          false,
        );
        const result = await listAdminReadingPassages({
          page: 1,
          jlpt: 4,
          quality: "missing-translation",
        });
        const next = await listAdminReadingPassages({
          page: Math.ceil(result.total / result.pageSize) + 1,
          jlpt: 4,
          quality: "missing-translation",
        });
        expect(next.passages).toEqual([]);
        expect(next.total).toBe(result.total);
      } finally {
        try {
          await prisma.readingPassage.deleteMany({
            where: { title: { startsWith: prefix } },
          });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
