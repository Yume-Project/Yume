import type { Prisma, PrismaClient } from "../../../generated/prisma/client.js";
import {
  key,
  level,
  toCandidate,
  type Entry,
  type Candidate,
  type Kind,
} from "./content-import-format.js";
import { findContentConflicts } from "./content-import-conflicts.js";

export const CONTENT_IMPORT_BATCH_SIZE = 25;
export type ImportOutcome = "imported" | "skipped" | "conflict";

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

export async function processImportBatch(
  prisma: PrismaClient,
  entries: Entry[],
  options: {
    timeout?: number;
    saveProgress?: (
      tx: Prisma.TransactionClient,
      outcomes: ImportOutcome[],
    ) => Promise<void>;
  } = {},
) {
  return prisma.$transaction(
    async (tx) => {
      if (options.timeout !== undefined) {
        // Bound PostgreSQL's lock wait as well as Prisma's transaction timeout.
        const lockTimeout = String(Math.min(options.timeout, 3_000));
        await tx.$queryRaw`SELECT set_config('lock_timeout', ${lockTimeout}, true)`;
      }
      // The CLI and web path share the lock. Receipts commit with their rows.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(89751104)`;
      const candidates = entries.map(toCandidate);
      const receipts = await tx.contentImportReceipt.findMany({
        where: {
          OR: candidates.map(({ kind, sourceId }) => ({ kind, sourceId })),
        },
        select: { kind: true, sourceId: true, digest: true },
      });
      const receiptDigests = new Map(
        receipts.map(({ kind, sourceId, digest }) => [
          JSON.stringify([kind, sourceId]),
          digest,
        ]),
      );
      const pendingByKind = new Map<Kind, Candidate[]>();
      for (const candidate of candidates) {
        if (
          receiptDigests.has(
            JSON.stringify([candidate.kind, candidate.sourceId]),
          )
        )
          continue;
        const pending = pendingByKind.get(candidate.kind) ?? [];
        pending.push(candidate);
        pendingByKind.set(candidate.kind, pending);
      }
      const conflicts = new Map<Kind, Set<string>>();
      for (const [kind, pending] of pendingByKind) {
        conflicts.set(kind, await findContentConflicts(tx, kind, pending));
      }

      const outcomes: ImportOutcome[] = [];
      const insertedKeys = new Set<string>();
      for (const [index, entry] of entries.entries()) {
        const { kind, sourceId, naturalKey, digest } = candidates[index];
        const receiptId = JSON.stringify([kind, sourceId]);
        const prior = receiptDigests.get(receiptId);
        const contentKey = JSON.stringify([kind, naturalKey]);
        if (prior !== undefined) {
          outcomes.push(prior === digest ? "skipped" : "conflict");
        } else if (
          insertedKeys.has(contentKey) ||
          conflicts.get(kind)?.has(sourceId)
        ) {
          outcomes.push("conflict");
        } else {
          await insert(tx, entry);
          await tx.contentImportReceipt.create({
            data: { kind, sourceId, digest },
          });
          receiptDigests.set(receiptId, digest);
          insertedKeys.add(contentKey);
          outcomes.push("imported");
        }
      }

      await options.saveProgress?.(tx, outcomes);
      return outcomes;
    },
    { timeout: options.timeout ?? 60_000 },
  );
}
