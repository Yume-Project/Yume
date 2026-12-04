import "dotenv/config";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../generated/prisma/client.js";

import {
  ImportLineError,
  kinds,
  key,
  level,
  readImportEntries,
  toCandidate,
  type Entry,
  type Kind,
} from "../src/modules/content-import/content-import-format.js";
import { findContentConflicts } from "../src/modules/content-import/content-import-conflicts.js";

type Outcome = "imported" | "skipped" | "conflict";
const batchSize = 25;

async function* readEntries(directory: string) {
  for (const kind of kinds) {
    try {
      yield* readImportEntries(kind, join(directory, `${kind}.ndjson`));
    } catch (error) {
      if (error instanceof ImportLineError) {
        throw new Error(`${kind}.ndjson:${error.line}: ${error.message}`, {
          cause: error,
        });
      }
      throw error;
    }
  }
}

async function insert(
  tx: Prisma.TransactionClient,
  entry: Entry,
): Promise<void> {
  switch (entry.kind) {
    case "kanji": {
      const { sourceId: _sourceId, jlpt, ...kanji } = entry.record;
      await tx.kanji.create({ data: { ...kanji, jlpt: level(jlpt) } });
      return;
    }
    case "vocabulary": {
      const { sourceId, text, jlpt, readings, senses } = entry.record;
      const externalId = `content-import:${key(sourceId)}`;
      const numericLevel = level(jlpt);
      const characters = Array.from(
        new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text),
        ({ segment }) => segment,
      );
      const kanji = await tx.kanji.findMany({
        where: {
          character: {
            in: [
              ...new Set(
                characters.filter((character) =>
                  /^\p{Script=Han}$/u.test(character),
                ),
              ),
            ],
          },
        },
        select: { character: true, id: true },
      });
      const kanjiIds = new Map(
        kanji.map(({ character, id }) => [character, id]),
      );
      await tx.word.create({
        data: {
          text,
          externalId,
          jlpt: numericLevel === null ? null : 6 - numericLevel,
          readings: { create: readings },
          senses: {
            create: senses.map(({ partOfSpeech, glosses }, index) => ({
              position: index + 1,
              partOfSpeech,
              glosses: {
                create: glosses.map((gloss) => ({
                  lang: "vi",
                  text: gloss,
                  source: "content-import",
                })),
              },
            })),
          },
          wordKanjis: {
            create: characters.flatMap((character, index) => {
              const kanjiId = kanjiIds.get(character);
              return kanjiId === undefined
                ? []
                : [{ kanjiId, position: index + 1 }];
            }),
          },
        },
      });
      return;
    }
    case "grammar": {
      const { title, pattern, meaning, jlpt, examples } = entry.record;
      await tx.grammar.create({
        data: {
          title,
          pattern,
          meaning,
          jlpt: level(jlpt),
          examples: {
            create: examples.map(({ vietnamese, ...example }, index) => ({
              ...example,
              english: vietnamese,
              position: index + 1,
            })),
          },
        },
      });
      return;
    }
    case "reading": {
      const { title, content, translation, jlpt, questions } = entry.record;
      await tx.readingPassage.create({
        data: {
          title,
          content,
          translation,
          jlpt: level(jlpt),
          questions: {
            create: questions.map((question, index) => ({
              ...question,
              position: index + 1,
            })),
          },
        },
      });
      return;
    }
    case "flashcards": {
      const { sourceId, name, description, cards } = entry.record;
      const seedKey = `content-import:${key(sourceId)}`;
      await tx.flashcardDeck.create({
        data: {
          visibility: "SHARED",
          seedKey,
          name,
          description,
          cards: {
            create: cards.map(({ sourceId: cardId, front, back }, index) => ({
              seedKey: `content-import:${key(sourceId, cardId)}`,
              front,
              back,
              position: index + 1,
            })),
          },
        },
      });
      return;
    }
  }
}

async function processBatch(prisma: PrismaClient, entries: Entry[]) {
  return prisma.$transaction(
    async (tx) => {
      // Serialize importer batches across processes. Each receipt commits with its content.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(89751104)`;
      const outcomes: Outcome[] = [];
      for (const entry of entries) {
        const { kind, record } = entry;
        const receiptKey = { kind, sourceId: record.sourceId };
        const candidate = toCandidate(entry);
        const { digest } = candidate;
        const receipt = await tx.contentImportReceipt.findUnique({
          where: { kind_sourceId: receiptKey },
        });
        if (receipt) {
          outcomes.push(receipt.digest === digest ? "skipped" : "conflict");
        } else if (
          !(await findContentConflicts(tx, kind, [candidate])).has(
            record.sourceId,
          )
        ) {
          await insert(tx, entry);
          await tx.contentImportReceipt.create({
            data: { ...receiptKey, digest },
          });
          outcomes.push("imported");
        } else {
          outcomes.push("conflict");
        }
      }
      return outcomes;
    },
    { timeout: 60_000 },
  );
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { apply: { type: "boolean" } },
    allowPositionals: true,
  });
  const [directory] = positionals;
  if (!directory || positionals.length !== 1) {
    throw new Error(
      "Usage: pnpm db:import-content /absolute/path/to/data [--apply]",
    );
  }

  const seen = new Map<Kind, Set<string>>(
    kinds.map((kind) => [kind, new Set()]),
  );
  let valid = 0;
  let rejected = 0;
  for await (const entry of readEntries(directory)) {
    const location = `${entry.kind}.ndjson:${entry.line}`;
    if ("error" in entry) {
      rejected++;
      console.error(`${location}: ${entry.error}`);
      continue;
    }
    const ids = seen.get(entry.kind)!;
    if (ids.has(entry.record.sourceId)) {
      rejected++;
      console.error(
        `${location}: duplicate sourceId ${JSON.stringify(entry.record.sourceId)}`,
      );
      continue;
    }
    ids.add(entry.record.sourceId);
    valid++;
  }
  seen.clear();
  console.log(JSON.stringify({ valid, rejected }));
  if (rejected) {
    process.exitCode = 1;
    return;
  }
  if (!values.apply) return;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString)
    throw new Error("DATABASE_URL is required for --apply.");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  const totals = { imported: 0, skipped: 0, conflict: 0 };
  let batch: Entry[] = [];

  async function commitBatch() {
    if (!batch.length) return;
    const outcomes = await processBatch(prisma, batch);
    for (const [index, outcome] of outcomes.entries()) {
      totals[outcome]++;
      if (outcome === "conflict") {
        const { kind, line, record } = batch[index];
        console.error(
          `${kind}.ndjson:${line}: conflict for ${JSON.stringify(record.sourceId)}`,
        );
      }
    }
    batch = [];
  }

  try {
    for await (const entry of readEntries(directory)) {
      if ("error" in entry)
        throw new Error(
          `${entry.kind}.ndjson:${entry.line}: input changed after validation`,
        );
      batch.push(entry);
      if (batch.length === batchSize) await commitBatch();
    }
    await commitBatch();
  } finally {
    console.log(JSON.stringify(totals));
    await prisma.$disconnect();
  }
  if (totals.conflict) process.exitCode = 1;
}

main().catch((error: unknown) => {
  // Avoid logging driver details that may include database configuration.
  const message =
    error instanceof Error && error.name === "Error"
      ? error.message
      : "Import failed. Check the input, database connection, and applied migrations.";
  console.error(message);
  process.exitCode = 1;
});
