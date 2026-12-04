import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { WordQualityFilter } from "@app/shared";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Vocabulary quality filters on PostgreSQL",
  () => {
    it("distinguishes absent metadata from incomplete content and combines search with the filter", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { listWordsByQuality } =
        await import("../src/modules/words/words.service.js");
      const prefix = `quality-${randomUUID()}-`;
      try {
        const [unclassified, noVietnamese, noReading, complete, empty] =
          await prisma.$transaction([
            prisma.word.create({
              data: {
                text: prefix + "unclassified",
                readings: { create: { kana: "あ", isPrimary: true } },
                senses: {
                  create: {
                    position: 1,
                    glosses: { create: { lang: "vi", text: "Ví dụ" } },
                  },
                },
              },
            }),
            prisma.word.create({
              data: {
                text: prefix + "foreign-only",
                jlpt: 5,
                readings: { create: { kana: "い", isPrimary: true } },
                senses: {
                  create: {
                    position: 1,
                    glosses: { create: { lang: "en", text: "meaning" } },
                  },
                },
              },
            }),
            prisma.word.create({
              data: {
                text: prefix + "missing-reading",
                jlpt: 5,
                senses: {
                  create: {
                    position: 1,
                    glosses: { create: { lang: "vi", text: "Nghĩa" } },
                  },
                },
              },
            }),
            prisma.word.create({
              data: {
                text: prefix + "complete",
                jlpt: 5,
                readings: { create: { kana: "う", isPrimary: true } },
                senses: {
                  create: [
                    { position: 1 },
                    {
                      position: 2,
                      glosses: { create: { lang: "vi", text: "Có nghĩa" } },
                    },
                  ],
                },
              },
            }),
            prisma.word.create({
              data: {
                text: prefix + "empty",
                jlpt: 5,
                readings: { create: { kana: "", isPrimary: true } },
                senses: {
                  create: {
                    position: 1,
                    glosses: { create: { lang: "vi", text: "" } },
                  },
                },
              },
            }),
          ]);

        async function ids(quality: WordQualityFilter, q = prefix) {
          const result = await listWordsByQuality({ page: 1, q, quality });
          expect(result.total).toBe(result.words.length);
          return result.words.map(({ id }) => id);
        }

        expect(await ids("unclassified-jlpt")).toEqual([unclassified.id]);
        expect(await ids("missing-vietnamese-gloss")).toEqual([
          empty.id,
          noVietnamese.id,
        ]);
        expect(await ids("missing-reading")).toEqual([empty.id, noReading.id]);
        expect(await ids("missing-reading", complete.text)).toEqual([]);
        expect(
          await ids("missing-vietnamese-gloss", noVietnamese.text),
        ).toEqual([noVietnamese.id]);
      } finally {
        try {
          await prisma.word.deleteMany({
            where: { text: { startsWith: prefix } },
          });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Vocabulary review candidates on PostgreSQL",
  () => {
    it("finds exact homographs and invalid primary flags with bounded pages", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { listWordsByQuality } =
        await import("../src/modules/words/words.service.js");
      const prefix = `review-${randomUUID()}-`;
      async function create(
        suffix: string,
        readings: { kana: string; isPrimary: boolean }[],
      ) {
        return prisma.word.create({
          data: { text: prefix + suffix, readings: { create: readings } },
        });
      }
      try {
        const homograph = await create("same", [
          { kana: prefix + "match-kana", isPrimary: true },
        ]);
        const peer = await create("same", [
          { kana: "ことば", isPrimary: true },
        ]);
        await create("Same", [{ kana: "ことば", isPrimary: true }]);
        await create("no-reading", []);
        const noPrimary = await create("no-primary", [
          { kana: "か", isPrimary: false },
        ]);
        const multiple = await create("multiple", [
          { kana: "き", isPrimary: true },
          { kana: "く", isPrimary: true },
        ]);
        const blankPrimary = await create("blank-primary", [
          { kana: "", isPrimary: true },
          { kana: "け", isPrimary: false },
        ]);
        await create("blank-only", [{ kana: "", isPrimary: true }]);

        const duplicates = await listWordsByQuality({
          quality: "duplicate-spelling",
          q: prefix,
          page: 1,
        });
        expect(duplicates.words.map(({ id }) => id)).toEqual([
          homograph.id,
          peer.id,
        ]);
        expect(duplicates.total).toBe(2);

        const narrower = await listWordsByQuality({
          quality: "duplicate-spelling",
          q: prefix + "match-kana",
          page: 1,
        });
        expect(narrower.words.map(({ id }) => id)).toEqual([homograph.id]);
        const outOfBounds = await listWordsByQuality({
          quality: "duplicate-spelling",
          q: prefix,
          page: 2,
        });
        expect(outOfBounds).toMatchObject({
          total: 2,
          page: 2,
          pageSize: 20,
          words: [],
        });

        const invalid = await listWordsByQuality({
          quality: "invalid-primary-reading",
          q: prefix,
          page: 1,
        });
        expect(invalid.words).toMatchObject([
          {
            id: blankPrimary.id,
            primaryReadingReview: { markedCount: 1, hasBlankPrimary: true },
          },
          {
            id: multiple.id,
            primaryReadingReview: { markedCount: 2, hasBlankPrimary: false },
          },
          {
            id: noPrimary.id,
            primaryReadingReview: { markedCount: 0, hasBlankPrimary: false },
          },
        ]);
        expect(invalid.total).toBe(3);
        expect(
          (
            await listWordsByQuality({
              quality: "invalid-primary-reading",
              q: "' OR true --",
              page: 1,
            })
          ).total,
        ).toBe(0);
      } finally {
        try {
          await prisma.word.deleteMany({
            where: { text: { startsWith: prefix } },
          });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
