import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Grammar bulk JLPT on PostgreSQL",
  () => {
    let prisma: typeof import("../src/lib/prisma.js").prisma;
    let update: (
      input: import("@app/shared").GrammarBulkJlptInput,
    ) => Promise<{ matchedCount: number }>;
    const pattern = randomUUID();
    let first: number;
    let second: number;
    const select = {
      jlpt: true,
      meaning: true,
      examples: { select: { japanese: true } },
    } as const;

    beforeAll(async () => {
      ({ prisma } = await import("../src/lib/prisma.js"));
      const { bulkUpdateGrammarJlpt } =
        await import("../src/modules/grammar/grammar.service.js");
      update = (input) => bulkUpdateGrammarJlpt(input, 19190);
      const data = { title: pattern, pattern, meaning: "Giữ nguyên", jlpt: 5 };
      const [a, b] = await prisma.$transaction([
        prisma.grammar.create({
          data: {
            ...data,
            examples: {
              create: { japanese: "例文", english: "Ví dụ", position: 1 },
            },
          },
        }),
        prisma.grammar.create({ data }),
      ]);
      first = a.id;
      second = b.id;
    });

    afterAll(async () => {
      if (!prisma) return;
      try {
        await prisma.grammar.deleteMany({ where: { pattern } });
      } finally {
        await prisma.$disconnect();
      }
    });

    it("rolls back for missing or stale rows and allows only one competing change", async () => {
      const items = [
        { id: first, expectedJlpt: 5 },
        { id: second, expectedJlpt: 5 },
      ];
      await expect(
        update({ items: [items[0], { id: -1, expectedJlpt: 5 }], jlpt: 1 }),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        (await prisma.grammar.findUniqueOrThrow({ where: { id: first } })).jlpt,
      ).toBe(5);

      const results = await Promise.allSettled([
        update({ items, jlpt: 2 }),
        update({ items, jlpt: 3 }),
      ]);
      expect(
        results.filter(({ status }) => status === "fulfilled"),
      ).toHaveLength(1);
      expect(results.find(({ status }) => status === "rejected")).toMatchObject(
        { reason: { status: 409 } },
      );

      const current = await prisma.grammar.findUniqueOrThrow({
        where: { id: first },
        select,
      });
      await expect(
        update({
          items: [{ id: first, expectedJlpt: current.jlpt }, items[1]],
          jlpt: null,
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        await prisma.grammar.findUniqueOrThrow({
          where: { id: first },
          select,
        }),
      ).toEqual(current);
      await expect(
        update({
          items: items.map(({ id }) => ({ id, expectedJlpt: current.jlpt })),
          jlpt: null,
        }),
      ).resolves.toEqual({ matchedCount: 2 });
      expect(
        await prisma.grammar.findUniqueOrThrow({
          where: { id: first },
          select,
        }),
      ).toEqual({
        jlpt: null,
        meaning: "Giữ nguyên",
        examples: [{ japanese: "例文" }],
      });
    });
  },
);

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Grammar quality filters on PostgreSQL",
  () => {
    it("detects legacy blanks and exact duplicate patterns with stable paging", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { listAdminGrammars } =
        await import("../src/modules/grammar/grammar.service.js");
      const prefix = randomUUID();
      const translated = {
        japanese: "日本語",
        english: "Tiếng Nhật",
        position: 1,
      };
      try {
        const [missingExample, missingTranslation, peer, nearMatch, blank] =
          await prisma.$transaction([
            prisma.grammar.create({
              data: {
                title: prefix + "missing",
                pattern: prefix + "A",
                meaning: " \t\n\u3000",
                jlpt: 5,
              },
            }),
            prisma.grammar.create({
              data: {
                title: prefix + "translation",
                pattern: prefix + "A",
                meaning: "Có nghĩa",
                jlpt: 4,
                examples: {
                  create: [
                    translated,
                    { japanese: "例", english: " \t\u3000", position: 2 },
                  ],
                },
              },
            }),
            prisma.grammar.create({
              data: {
                title: prefix + "peer",
                pattern: prefix + "A",
                meaning: "Có nghĩa",
                jlpt: null,
                examples: { create: translated },
              },
            }),
            prisma.grammar.create({
              data: {
                title: prefix + "near",
                pattern: prefix + "a",
                meaning: "Có nghĩa",
                jlpt: 4,
                examples: { create: translated },
              },
            }),
            prisma.grammar.create({
              data: {
                title: prefix + "blank",
                pattern: "",
                meaning: "",
                jlpt: null,
              },
            }),
          ]);

        const query = { keyword: prefix, page: 1, pageSize: 20 };
        const cases = [
          ["missing-explanation", [missingExample.id, blank.id]],
          ["missing-examples", [missingExample.id, blank.id]],
          ["missing-example-translation", [missingTranslation.id]],
          [
            "duplicate-pattern",
            [missingExample.id, missingTranslation.id, peer.id],
          ],
        ] as const;
        for (const [quality, ids] of cases) {
          const result = await listAdminGrammars({ ...query, quality });
          expect(result.grammars.map(({ id }) => id)).toEqual(ids);
          expect(result.total).toBe(ids.length);
        }

        const narrowed = await listAdminGrammars({
          ...query,
          quality: "duplicate-pattern",
          keyword: missingTranslation.title,
          jlpt: 4,
        });
        expect(narrowed.grammars.map(({ id }) => id)).toEqual([
          missingTranslation.id,
        ]);
        expect(
          (
            await listAdminGrammars({
              ...query,
              quality: "duplicate-pattern",
              keyword: nearMatch.title,
            })
          ).total,
        ).toBe(0);
        expect(
          await listAdminGrammars({
            ...query,
            quality: "duplicate-pattern",
            page: 4,
            pageSize: 1,
          }),
        ).toEqual({ total: 3, page: 4, pageSize: 1, grammars: [] });
        expect(
          (
            await listAdminGrammars({
              ...query,
              quality: "duplicate-pattern",
              page: 2,
              pageSize: 1,
            })
          ).grammars.map(({ id }) => id),
        ).toEqual([missingTranslation.id]);
      } finally {
        try {
          await prisma.grammar.deleteMany({
            where: { title: { startsWith: prefix } },
          });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
