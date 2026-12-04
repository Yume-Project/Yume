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
