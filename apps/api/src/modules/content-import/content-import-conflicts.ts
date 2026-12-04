import type { Prisma } from "../../../generated/prisma/client.js";
import { key, type Candidate, type Kind } from "./content-import-format.js";

type ConflictDatabase = Pick<
  Prisma.TransactionClient,
  "kanji" | "word" | "grammar" | "readingPassage" | "flashcardDeck"
>;

export async function findContentConflicts(
  db: ConflictDatabase,
  kind: Kind,
  candidates: Candidate[],
): Promise<Set<string>> {
  const names = [...new Set(candidates.map(({ naturalKey }) => naturalKey))];
  const sources = candidates.map(({ sourceId }) => sourceId);
  const sourceKeys = sources.map((id) => `content-import:${key(id)}`);
  let existingNames: string[];
  let existingKeys: (string | null)[] = [];
  switch (kind) {
    case "kanji": {
      const rows = await db.kanji.findMany({
        where: { character: { in: names } },
        distinct: ["character"],
        select: { character: true },
      });
      existingNames = rows.map(({ character }) => character);
      break;
    }
    case "vocabulary": {
      const [words, keys] = await Promise.all([
        db.word.groupBy({ by: ["text"], where: { text: { in: names } } }),
        db.word.findMany({
          where: { externalId: { in: sourceKeys } },
          select: { externalId: true },
        }),
      ]);
      existingNames = words.map(({ text }) => text);
      existingKeys = keys.map(({ externalId }) => externalId);
      break;
    }
    case "grammar": {
      const rows = await db.grammar.groupBy({
        by: ["pattern"],
        where: { pattern: { in: names } },
      });
      existingNames = rows.map(({ pattern }) => pattern);
      break;
    }
    case "reading": {
      const rows = await db.readingPassage.groupBy({
        by: ["title"],
        where: { title: { in: names } },
      });
      existingNames = rows.map(({ title }) => title);
      break;
    }
    case "flashcards": {
      const [decks, keys] = await Promise.all([
        db.flashcardDeck.groupBy({
          by: ["name"],
          where: { name: { in: names }, visibility: "SHARED" },
        }),
        db.flashcardDeck.findMany({
          where: { seedKey: { in: sourceKeys } },
          select: { seedKey: true },
        }),
      ]);
      existingNames = decks.map(({ name }) => name);
      existingKeys = keys.map(({ seedKey }) => seedKey);
      break;
    }
  }
  const presentNames = new Set(existingNames);
  const presentKeys = new Set(existingKeys);
  return new Set(
    candidates.flatMap(({ sourceId, naturalKey }, index) =>
      presentNames.has(naturalKey) || presentKeys.has(sourceKeys[index])
        ? [sourceId]
        : [],
    ),
  );
}
