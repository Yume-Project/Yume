import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Kanji bulk metadata on PostgreSQL",
  () => {
    it("updates fields independently and rolls back incomplete batches", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateKanjiMetadata: auditedUpdate } =
        await import("../src/modules/kanji/kanji.service.js");
      const bulkUpdateKanjiMetadata = (
        input: Parameters<typeof auditedUpdate>[0],
      ) => auditedUpdate(input, 19192);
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

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Kanji quality filters on PostgreSQL",
  () => {
    it("separates optional and missing data from numeric values outside the supported ranges", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { listAdminKanji, bulkUpdateKanjiMetadata: auditedUpdate } =
        await import("../src/modules/kanji/kanji.service.js");
      const bulkUpdateKanjiMetadata = (
        input: Parameters<typeof auditedUpdate>[0],
      ) => auditedUpdate(input, 19192);
      const marker = randomUUID();
      try {
        const [
          missing,
          emptyRadical,
          invalidJlpt,
          invalidGrade,
          invalidStrokes,
        ] = await prisma.$transaction([
          prisma.kanji.create({ data: { character: marker + "未" } }),
          prisma.kanji.create({
            data: {
              character: marker + "空",
              grade: 10,
              jlpt: 2,
              strokeCount: 90,
              radical: "",
            },
          }),
          prisma.kanji.create({
            data: {
              character: marker + "級",
              grade: 8,
              jlpt: 9,
              strokeCount: 10,
              radical: "糸",
            },
          }),
          prisma.kanji.create({
            data: {
              character: marker + "年",
              grade: 7,
              jlpt: 3,
              strokeCount: 10,
              radical: "干",
            },
          }),
          prisma.kanji.create({
            data: {
              character: marker + "画",
              grade: 9,
              jlpt: 4,
              strokeCount: 101,
              radical: "田",
            },
          }),
        ]);
        await prisma.word.create({
          data: {
            text: marker,
            wordKanjis: { create: { kanjiId: emptyRadical.id, position: 0 } },
          },
        });

        const filters = [
          ["missing-jlpt", [missing.id]],
          ["missing-grade", [missing.id]],
          ["missing-strokes", [missing.id]],
          ["missing-radical", [missing.id, emptyRadical.id]],
          [
            "missing-vocabulary-links",
            [missing.id, invalidJlpt.id, invalidGrade.id, invalidStrokes.id],
          ],
          [
            "invalid-numeric-metadata",
            [invalidJlpt.id, invalidGrade.id, invalidStrokes.id],
          ],
        ] as const;
        for (const [quality, expected] of filters) {
          const result = await listAdminKanji({
            keyword: marker,
            quality,
            page: 1,
            pageSize: 20,
          });
          expect(result.kanji.map(({ id }) => id)).toEqual(expected);
          expect(result.total).toBe(expected.length);
        }

        await bulkUpdateKanjiMetadata({
          field: "jlpt",
          items: [{ id: invalidJlpt.id, expected: 9 }],
          value: 5,
        });
        const firstPage = await listAdminKanji({
          keyword: marker,
          quality: "invalid-numeric-metadata",
          page: 1,
          pageSize: 1,
        });
        expect(firstPage.kanji.map(({ id }) => id)).toEqual([invalidGrade.id]);
        expect(firstPage.total).toBe(2);
      } finally {
        try {
          await prisma.word.deleteMany({ where: { text: marker } });
          await prisma.kanji.deleteMany({
            where: { character: { startsWith: marker } },
          });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
