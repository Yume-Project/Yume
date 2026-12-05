import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Vocabulary bulk JLPT on PostgreSQL",
  () => {
    it("round-trips levels, rolls back and preserves vocabulary relationships", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { bulkUpdateWordJlpt: auditedUpdate, getWordById } =
        await import("../src/modules/words/words.service.js");
      const bulkUpdateWordJlpt = (input: Parameters<typeof auditedUpdate>[0]) =>
        auditedUpdate(input, 19194);
      const { invertWordJlpt } = await import("@app/shared");
      const marker = randomUUID();
      const email = `${marker}@example.test`;
      const character = `試${marker}`;
      try {
        const [user, kanji] = await prisma.$transaction([
          prisma.user.create({
            data: {
              email,
              passwordHash: "test fixture",
              displayName: "Bulk test",
            },
          }),
          prisma.kanji.create({ data: { character } }),
        ]);
        const word = await prisma.word.create({
          data: {
            text: marker,
            jlpt: 1,
            readings: { create: { kana: "ためし", isPrimary: true } },
            senses: {
              create: {
                position: 1,
                partOfSpeech: ["n"],
                glosses: { create: { lang: "vi", text: "Thử" } },
              },
            },
            favoriteWords: { create: { userId: user.id } },
            wordKanjis: { create: { kanjiId: kanji.id, position: 0 } },
          },
        });
        const selection = { id: word.id, expectedJlpt: 5 };
        const baseline = await getWordById(word.id);
        expect(invertWordJlpt(baseline.jlpt)).toBe(5);

        await expect(
          bulkUpdateWordJlpt({
            items: [selection, { ...selection, id: -1 }],
            jlpt: 1,
          }),
        ).rejects.toMatchObject({ status: 409 });
        expect(await getWordById(word.id)).toEqual(baseline);

        const outcomes = await Promise.allSettled([
          bulkUpdateWordJlpt({ items: [selection], jlpt: 1 }),
          bulkUpdateWordJlpt({ items: [selection], jlpt: 1 }),
        ]);
        expect(
          outcomes.filter(({ status }) => status === "fulfilled"),
        ).toHaveLength(1);
        expect(
          outcomes.find(({ status }) => status === "rejected"),
        ).toMatchObject({ reason: { status: 409 } });
        const updated = await getWordById(word.id);
        expect(invertWordJlpt(updated.jlpt)).toBe(1);
        expect(updated).toEqual({ ...baseline, jlpt: 5 });

        await expect(
          bulkUpdateWordJlpt({
            items: [{ ...selection, expectedJlpt: 1 }],
            jlpt: null,
          }),
        ).resolves.toEqual({ matchedCount: 1 });
        expect(await getWordById(word.id)).toEqual({ ...baseline, jlpt: null });
        expect(
          await prisma.favoriteWord.count({
            where: { wordId: word.id, userId: user.id },
          }),
        ).toBe(1);
        expect(
          await prisma.wordKanji.count({
            where: { wordId: word.id, kanjiId: kanji.id },
          }),
        ).toBe(1);
      } finally {
        try {
          await prisma.word.deleteMany({ where: { text: marker } });
          await prisma.kanji.deleteMany({ where: { character } });
          await prisma.user.deleteMany({ where: { email } });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
