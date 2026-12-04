import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Grammar bulk JLPT on PostgreSQL",
  () => {
    let prisma: typeof import("../src/lib/prisma.js").prisma;
    let update: typeof import("../src/modules/grammar/grammar.service.js").bulkUpdateGrammarJlpt;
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
      ({ bulkUpdateGrammarJlpt: update } =
        await import("../src/modules/grammar/grammar.service.js"));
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
