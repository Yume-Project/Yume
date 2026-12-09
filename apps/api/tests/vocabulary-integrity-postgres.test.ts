import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.WORD_SINGLE_AUDIT_DB_TEST !== "1")(
  "Vocabulary edit integrity on PostgreSQL",
  () => {
    it("round-trips all readings/gloss languages/POS codes and updates repeated Kanji links atomically", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createWord, updateWord, getWordForEdit } =
        await import("../src/modules/words/words.service.js");
      const marker = randomUUID();
      // Unique fixture graphemes avoid dependence on or modification of catalog Kanji.
      const text = "𱁬";
      const existing = await prisma.kanji.findUnique({
        where: { character: text },
      });
      const character =
        existing ?? (await prisma.kanji.create({ data: { character: text } }));
      let id: number | undefined;
      try {
        const created = await createWord(
          {
            text: marker + text + text,
            jlpt: 1,
            readings: [
              { kana: "かな", isPrimary: true },
              { kana: "かん", isPrimary: false },
            ],
            senses: [
              {
                partOfSpeech: ["n", "v1"],
                position: 3,
                glosses: [
                  { lang: "vi", text: "Nghĩa", source: "local" },
                  { lang: "en", text: "Meaning", source: "jmdict" },
                ],
              },
            ],
          },
          19301,
        );
        id = created.id;
        const before = await getWordForEdit(id);
        await updateWord(id, before, 19301);
        expect(await getWordForEdit(id)).toEqual(before);
        let links = await prisma.wordKanji.findMany({
          where: { wordId: id },
          orderBy: { position: "asc" },
        });
        expect(links.map((l) => l.kanjiId)).toEqual([
          character.id,
          character.id,
        ]);
        await updateWord(id, { ...before, text: marker + "かな" }, 19301);
        links = await prisma.wordKanji.findMany({ where: { wordId: id } });
        expect(links).toEqual([]);
        expect(
          await prisma.kanji.findUnique({ where: { id: character.id } }),
        ).not.toBeNull();
      } finally {
        if (id) await prisma.word.delete({ where: { id } });
        if (!existing)
          await prisma.kanji.delete({ where: { id: character.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId: 19301 } });
        await prisma.$disconnect();
      }
    });
  },
);
