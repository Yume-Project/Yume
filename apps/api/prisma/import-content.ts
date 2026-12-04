import { KANJI_IMPORT_MAX_STROKES } from "@app/shared";
import "dotenv/config";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";
import { PrismaClient, type Prisma } from "../generated/prisma/client.js";

const nonemptyText = z
  .string()
  .trim()
  .min(1)
  .refine((value) => !value.includes("\0"), {
    message: "Text cannot contain a NUL character",
  });
const sourceIdSchema = nonemptyText.max(200);
const jlptSchema = z.enum(["N1", "N2", "N3", "N4", "N5"]).nullable();
const levels = { N1: 1, N2: 2, N3: 3, N4: 4, N5: 5 } as const;
const distinct = (values: string[]) => new Set(values).size === values.length;

const schemas = {
  kanji: z.strictObject({
    sourceId: sourceIdSchema,
    character: nonemptyText.regex(/^\p{Script=Han}$/u),
    strokeCount: z.int().positive().max(KANJI_IMPORT_MAX_STROKES).nullable(),
    radical: nonemptyText.nullable(),
    jlpt: jlptSchema,
    grade: z.int().positive().max(32767).nullable(),
  }),
  vocabulary: z.strictObject({
    sourceId: sourceIdSchema,
    text: nonemptyText,
    jlpt: jlptSchema,
    readings: z
      .array(z.strictObject({ kana: nonemptyText, isPrimary: z.boolean() }))
      .min(1)
      .refine((items) => items.filter((item) => item.isPrimary).length === 1, {
        message: "Exactly one primary reading is required",
      })
      .refine((items) => distinct(items.map((item) => item.kana)), {
        message: "Readings must be distinct",
      }),
    senses: z
      .array(
        z.strictObject({
          partOfSpeech: z.array(nonemptyText),
          glosses: z.array(nonemptyText).min(1),
        }),
      )
      .min(1),
  }),
  grammar: z.strictObject({
    sourceId: sourceIdSchema,
    title: nonemptyText,
    pattern: nonemptyText,
    meaning: nonemptyText,
    jlpt: jlptSchema,
    examples: z.array(
      z.strictObject({
        japanese: nonemptyText,
        reading: nonemptyText.nullable(),
        vietnamese: nonemptyText,
      }),
    ),
  }),
  reading: z.strictObject({
    sourceId: sourceIdSchema,
    title: nonemptyText,
    content: nonemptyText,
    translation: nonemptyText.nullable(),
    jlpt: jlptSchema,
    questions: z.array(
      z.strictObject({
        question: nonemptyText,
        options: z
          .array(nonemptyText)
          .length(4)
          .refine(distinct, { message: "Options must be distinct" }),
        correctIndex: z.int().min(0).max(3),
      }),
    ),
  }),
  flashcards: z.strictObject({
    sourceId: sourceIdSchema,
    name: nonemptyText,
    description: nonemptyText.nullable(),
    cards: z
      .array(
        z.strictObject({
          sourceId: sourceIdSchema,
          front: nonemptyText,
          back: nonemptyText,
        }),
      )
      .refine((items) => distinct(items.map((item) => item.sourceId)), {
        message: "Card source IDs must be distinct within the deck",
      }),
  }),
};

const kinds = [
  "kanji",
  "vocabulary",
  "grammar",
  "reading",
  "flashcards",
] as const;
type Kind = (typeof kinds)[number];
type RecordFor<K extends Kind> = z.infer<(typeof schemas)[K]>;
type Entry = {
  [K in Kind]: { kind: K; record: RecordFor<K>; line: number };
}[Kind];
type Outcome = "imported" | "skipped" | "conflict";
const maxLineBytes = 2 * 1024 * 1024;
const batchSize = 25;

async function* readLines(path: string) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let pending = Buffer.alloc(0);
  let line = 0;

  for await (const chunk of createReadStream(path)) {
    const data = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    let start = 0;
    for (
      let end = data.indexOf(10);
      end !== -1;
      end = data.indexOf(10, start)
    ) {
      line++;
      if (end - start > maxLineBytes)
        throw new Error(`${path}:${line}: record exceeds 2 MiB`);
      yield { line, raw: decoder.decode(data.subarray(start, end)) };
      start = end + 1;
    }
    pending = data.subarray(start);
    if (pending.length > maxLineBytes)
      throw new Error(`${path}:${line + 1}: record exceeds 2 MiB`);
  }
  if (pending.length) yield { line: line + 1, raw: decoder.decode(pending) };
}

async function* readEntries(directory: string) {
  for (const kind of kinds) {
    for await (const { line, raw } of readLines(
      join(directory, `${kind}.ndjson`),
    )) {
      if (!raw.trim()) continue;
      try {
        const record = schemas[kind].parse(JSON.parse(raw));
        yield { kind, record, line } as Entry;
      } catch (error) {
        if (error instanceof z.ZodError) {
          const details = error.issues.map(
            (issue) => `${issue.path.join(".") || "record"}: ${issue.message}`,
          );
          yield { kind, line, error: details.join("; ") };
        } else if (error instanceof SyntaxError) {
          yield { kind, line, error: "Invalid JSON" };
        } else {
          throw error;
        }
      }
    }
  }
}

function level(value: z.infer<typeof jlptSchema>) {
  return value === null ? null : levels[value];
}

function key(...parts: string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

async function insert(
  tx: Prisma.TransactionClient,
  entry: Entry,
): Promise<boolean> {
  switch (entry.kind) {
    case "kanji": {
      const { sourceId: _sourceId, jlpt, ...kanji } = entry.record;
      if (
        await tx.kanji.findUnique({
          where: { character: kanji.character },
          select: { id: true },
        })
      )
        return false;
      await tx.kanji.create({ data: { ...kanji, jlpt: level(jlpt) } });
      return true;
    }
    case "vocabulary": {
      const { sourceId, text, jlpt, readings, senses } = entry.record;
      const externalId = `content-import:${key(sourceId)}`;
      if (
        await tx.word.findFirst({
          where: { OR: [{ text }, { externalId }] },
          select: { id: true },
        })
      )
        return false;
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
      return true;
    }
    case "grammar": {
      const { title, pattern, meaning, jlpt, examples } = entry.record;
      if (
        await tx.grammar.findFirst({ where: { pattern }, select: { id: true } })
      )
        return false;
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
      return true;
    }
    case "reading": {
      const { title, content, translation, jlpt, questions } = entry.record;
      if (
        await tx.readingPassage.findFirst({
          where: { title },
          select: { id: true },
        })
      )
        return false;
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
      return true;
    }
    case "flashcards": {
      const { sourceId, name, description, cards } = entry.record;
      const seedKey = `content-import:${key(sourceId)}`;
      if (
        await tx.flashcardDeck.findFirst({
          where: { OR: [{ name, visibility: "SHARED" }, { seedKey }] },
          select: { id: true },
        })
      )
        return false;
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
      return true;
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
        const digest = createHash("sha256")
          .update(JSON.stringify(record))
          .digest("hex");
        const receipt = await tx.contentImportReceipt.findUnique({
          where: { kind_sourceId: receiptKey },
        });
        if (receipt) {
          outcomes.push(receipt.digest === digest ? "skipped" : "conflict");
        } else if (await insert(tx, entry)) {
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
