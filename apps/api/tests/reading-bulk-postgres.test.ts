import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Reading bulk JLPT on PostgreSQL",
  () => {
    it("sets and clears JLPT atomically while preserving quiz and learner data", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateReadingJlpt } =
        await import("../src/modules/reading/reading.service.js");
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
