import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Kanji bulk metadata on PostgreSQL",
  () => {
    it("updates fields independently and rolls back incomplete batches", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateKanjiMetadata } =
        await import("../src/modules/kanji/kanji.service.js");
      const marker = randomUUID();
      const character = `試${marker}`;
      try {
        const kanji = await prisma.kanji.create({
          data: {
            character,
            grade: 8,
            jlpt: 5,
            strokeCount: 13,
            radical: "言",
          },
        });
        const word = await prisma.word.create({
          data: {
            text: marker,
            wordKanjis: { create: { kanjiId: kanji.id, position: 0 } },
          },
        });
        const read = () =>
          prisma.kanji.findUniqueOrThrow({ where: { id: kanji.id } });
        const setGrade = {
          field: "grade",
          value: 10,
          items: [{ id: kanji.id, expected: 8 }],
        } as const;
        const outcomes = await Promise.allSettled([
          bulkUpdateKanjiMetadata({ ...setGrade, items: [...setGrade.items] }),
          bulkUpdateKanjiMetadata({
            field: "jlpt",
            value: null,
            items: [{ id: kanji.id, expected: 5 }],
          }),
        ]);
        expect(outcomes.every(({ status }) => status === "fulfilled")).toBe(
          true,
        );
        expect(await read()).toMatchObject({
          jlpt: null,
          grade: 10,
          radical: "言",
          strokeCount: 13,
        });

        await expect(
          bulkUpdateKanjiMetadata({
            field: "grade",
            value: null,
            items: [
              { id: kanji.id, expected: 10 },
              { id: -1, expected: 10 },
            ],
          }),
        ).rejects.toMatchObject({ status: 409 });
        expect((await read()).grade).toBe(10);

        const clearGrade = {
          field: "grade" as const,
          value: null,
          items: [{ id: kanji.id, expected: 10 }],
        };
        const competing = await Promise.allSettled([
          bulkUpdateKanjiMetadata(clearGrade),
          bulkUpdateKanjiMetadata(clearGrade),
        ]);
        expect(
          competing.filter(({ status }) => status === "fulfilled"),
        ).toHaveLength(1);
        expect(
          competing.find(({ status }) => status === "rejected"),
        ).toMatchObject({ reason: { status: 409 } });

        await bulkUpdateKanjiMetadata({
          field: "jlpt",
          value: 1,
          items: [{ id: kanji.id, expected: null }],
        });
        expect(await read()).toMatchObject({
          character,
          jlpt: 1,
          grade: null,
          radical: "言",
          strokeCount: 13,
        });
        expect(
          await prisma.wordKanji.count({
            where: { wordId: word.id, kanjiId: kanji.id },
          }),
        ).toBe(1);
      } finally {
        try {
          await prisma.word.deleteMany({ where: { text: marker } });
          await prisma.kanji.deleteMany({ where: { character } });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
