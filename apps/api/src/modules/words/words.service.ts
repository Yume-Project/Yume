import {
  BULK_JLPT_LIMIT,
  invertWordJlpt,
  type WordQualityFilter,
  type WordQualityQuery,
  type BulkJlptInput,
  type WordListQuery,
  type WordLookup,
  type CreateWordInput,
} from "@app/shared";
import { toRomaji } from "wanakana";
import { Prisma } from "../../../generated/prisma/client.js";
import { conflict, notFound } from "../../errors.js";
import { prisma } from "../../lib/prisma.js";

const WORD_NOT_FOUND_MESSAGE = "Không tìm thấy từ vựng phù hợp";

const partOfSpeechLabels: Record<string, string> = {
  n: "Danh từ",
  v1: "Động từ nhóm II",
  v5m: "Động từ nhóm I",
  "v5k-s": "Động từ nhóm I (bất quy tắc 行く)",
  vk: "Động từ bất quy tắc (くる)",
  "adj-i": "Tính từ -i",
  vt: "Ngoại động từ",
  vi: "Nội động từ",
};

const wordSelect = {
  id: true,
  text: true,
  jlpt: true,
  readings: {
    select: {
      id: true,
      kana: true,
      isPrimary: true,
    },
    orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
  },
  senses: {
    select: {
      id: true,
      partOfSpeech: true,
      position: true,
      glosses: {
        where: { lang: "vi" },
        select: { text: true },
        orderBy: { id: "asc" },
      },
    },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.WordSelect;

type WordRecord = Prisma.WordGetPayload<{ select: typeof wordSelect }>;

function toWordLookup(word: WordRecord): WordLookup {
  const kana = word.readings[0]?.kana ?? null;

  return {
    id: word.id,
    text: word.text,
    jlpt: word.jlpt,
    kana,
    romaji: kana === null ? null : toRomaji(kana),
    senses: word.senses.map((sense) => ({
      position: sense.position,
      partOfSpeech: sense.partOfSpeech.map(
        (code) => partOfSpeechLabels[code] ?? code,
      ),
      meanings: sense.glosses.map((gloss) => gloss.text),
    })),
  };
}

export function listWords(query: WordListQuery) {
  return queryWords(query);
}

const wordQualityConditions = {
  "unclassified-jlpt": { jlpt: null },
  "missing-vietnamese-gloss": {
    senses: { none: { glosses: { some: { lang: "vi", text: { not: "" } } } } },
  },
  "missing-reading": {
    readings: { none: { kana: { not: "" } } },
  },
} satisfies Record<
  Exclude<WordQualityFilter, "invalid-primary-reading" | "duplicate-spelling">,
  Prisma.WordWhereInput
>;

export function listWordsByQuality(query: WordQualityQuery) {
  const { quality, q, page } = query;
  if (
    quality === "invalid-primary-reading" ||
    quality === "duplicate-spelling"
  ) {
    return listWordReviewCandidates(q, page, quality);
  }
  return queryWords(
    { q, page, pageSize: BULK_JLPT_LIMIT },
    wordQualityConditions[quality],
  );
}

async function listWordReviewCandidates(
  q: string,
  page: number,
  quality: "invalid-primary-reading" | "duplicate-spelling",
) {
  const pageSize = BULK_JLPT_LIMIT;
  const pattern = `%${q}%`;
  // Match the public catalog's three search fields and case-insensitive contains semantics.
  const search = q
    ? Prisma.sql`AND (
    word.text ILIKE ${pattern}
    OR EXISTS (SELECT 1 FROM readings r WHERE r."wordId" = word.id AND r.kana ILIKE ${pattern})
    OR EXISTS (
      SELECT 1 FROM senses s JOIN glosses g ON g."senseId" = s.id
      WHERE s."wordId" = word.id AND g.lang = 'vi' AND g.text ILIKE ${pattern}
    )
  )`
    : Prisma.empty;

  const candidate =
    quality === "duplicate-spelling"
      ? Prisma.sql`word.text <> '' AND EXISTS (
        SELECT 1 FROM words peer WHERE peer.text = word.text AND peer.id <> word.id
      )`
      : Prisma.sql`EXISTS (
        SELECT 1 FROM readings r WHERE r."wordId" = word.id
        GROUP BY r."wordId"
        HAVING count(*) FILTER (WHERE r.kana <> '') > 0
          AND (
            count(*) FILTER (WHERE r."isPrimary") <> 1
            OR count(*) FILTER (WHERE r."isPrimary" AND r.kana <> '') <> 1
          )
      )`;

  return prisma.$transaction(
    async (tx) => {
      const [result] = await tx.$queryRaw<{ ids: number[]; total: number }[]>`
      WITH matches AS (
        SELECT word.id, word.text
        FROM words word
        WHERE ${candidate} ${search}
      )
      SELECT count(*)::integer AS total, ARRAY(
        SELECT id FROM matches ORDER BY text ASC, id ASC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      ) AS ids
      FROM matches
    `;
      const rows = await tx.word.findMany({
        where: { id: { in: result.ids } },
        orderBy: [{ text: "asc" }, { id: "asc" }],
        select: wordSelect,
      });

      const words = rows.map((row) => {
        const word = toWordLookup(row);
        if (quality !== "invalid-primary-reading") return word;
        const marked = row.readings.filter(({ isPrimary }) => isPrimary);
        return {
          ...word,
          primaryReadingReview: {
            markedCount: marked.length,
            hasBlankPrimary: marked.some(({ kana }) => kana === ""),
          },
        };
      });

      return { words, total: result.total, page, pageSize };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

async function queryWords(
  { q, page, pageSize }: WordListQuery,
  quality?: Prisma.WordWhereInput,
) {
  const search: Prisma.WordWhereInput = q
    ? {
        OR: [
          { text: { contains: q, mode: "insensitive" } },
          {
            readings: {
              some: { kana: { contains: q, mode: "insensitive" } },
            },
          },
          {
            senses: {
              some: {
                glosses: {
                  some: {
                    lang: "vi",
                    text: { contains: q, mode: "insensitive" },
                  },
                },
              },
            },
          },
        ],
      }
    : {};
  const where = quality ? { AND: [search, quality] } : search;

  const [words, total] = await prisma.$transaction([
    prisma.word.findMany({
      where,
      select: wordSelect,
      orderBy: [{ text: "asc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.word.count({ where }),
  ]);

  return {
    words: words.map(toWordLookup),
    total,
    page,
    pageSize,
  };
}

export async function getWordById(id: number) {
  const word = await prisma.word.findUnique({
    where: { id },
    select: wordSelect,
  });

  if (!word) {
    throw notFound(WORD_NOT_FOUND_MESSAGE);
  }

  return toWordLookup(word);
}
const wordAuditSelect = {
  id: true,
  text: true,
  jlpt: true,
  readings: { select: { kana: true, isPrimary: true }, orderBy: { id: "asc" } },
  senses: {
    select: {
      partOfSpeech: true,
      position: true,
      glosses: {
        select: { lang: true, text: true, source: true },
        orderBy: { id: "asc" },
      },
    },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.WordSelect;
function wordAuditSnapshot(
  row: Prisma.WordGetPayload<{ select: typeof wordAuditSelect }>,
) {
  return { ...row, jlpt: invertWordJlpt(row.jlpt) };
}

export async function getWordForEdit(id: number) {
  const row = await prisma.word.findUnique({
    where: { id },
    select: wordAuditSelect,
  });
  if (!row) throw notFound(WORD_NOT_FOUND_MESSAGE);
  return row;
}

async function wordKanjiLinks(tx: Prisma.TransactionClient, text: string) {
  const characters = Array.from(
    new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text),
    (item) => item.segment,
  );
  if (!characters.length) return [];
  // Lock referenced Kanji before touching existing links, so a concurrent Kanji
  // deletion cannot race a new FK insertion or invert parent/child lock order.
  const kanji = await tx.$queryRaw<{ id: number; character: string }[]>`
    SELECT id, character FROM kanji WHERE character IN (${Prisma.join([...new Set(characters)])})
    ORDER BY id FOR KEY SHARE`;
  const ids = new Map(kanji.map((item) => [item.character, item.id]));
  return characters.flatMap((character, index) => {
    const kanjiId = ids.get(character);
    return kanjiId === undefined ? [] : [{ kanjiId, position: index + 1 }];
  });
}

export async function createWord(data: CreateWordInput, actorId: number) {
  return prisma.$transaction(async (tx) => {
    const word = await tx.word.create({
      data: {
        text: data.text,
        wordKanjis: { create: await wordKanjiLinks(tx, data.text) },
        jlpt: data.jlpt ?? null,
        readings: {
          create: data.readings,
        },
        senses: {
          create: data.senses.map((sense) => ({
            partOfSpeech: sense.partOfSpeech,
            position: sense.position,
            glosses: {
              create: sense.glosses.map((g) => ({
                lang: g.lang ?? "vi",
                source: g.source ?? "jmdict",
                text: g.text,
              })),
            },
          })),
        },
      },
      select: wordSelect,
    });
    const after = await tx.word.findUniqueOrThrow({
      where: { id: word.id },
      select: wordAuditSelect,
    });
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "WORD_CREATE",
        changes: [
          { id: word.id, text: word.text, wordAfter: wordAuditSnapshot(after) },
        ],
      },
    });
    return word;
  });
}
export async function updateWord(
  id: number,
  data: CreateWordInput,
  actorId: number,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE words, readings, senses, glosses, word_kanji, favorite_words IN ROW EXCLUSIVE MODE`;
    await tx.$executeRaw`SELECT id FROM words WHERE id = ${id} FOR UPDATE`;
    const existing = await tx.word.findUnique({
      where: { id },
      select: wordAuditSelect,
    });
    if (!existing) {
      throw notFound(WORD_NOT_FOUND_MESSAGE);
    }

    const word = await tx.word.update({
      where: { id },
      data: {
        text: data.text,
        ...(existing.text !== data.text && {
          wordKanjis: {
            deleteMany: {},
            create: await wordKanjiLinks(tx, data.text),
          },
        }),
        jlpt: data.jlpt ?? null,
        readings: {
          deleteMany: {}, // Xóa cách đọc cũ
          create: data.readings, // Tạo mới
        },
        senses: {
          deleteMany: {}, // Xóa nghĩa cũ (glosses tự xóa theo)
          create: data.senses.map((sense) => ({
            partOfSpeech: sense.partOfSpeech,
            position: sense.position,
            glosses: {
              create: sense.glosses.map((g) => ({
                lang: g.lang ?? "vi",
                source: g.source ?? "jmdict",
                text: g.text,
              })),
            },
          })),
        },
      },
      select: wordSelect,
    });
    const after = await tx.word.findUniqueOrThrow({
      where: { id },
      select: wordAuditSelect,
    });
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "WORD_UPDATE",
        changes: [
          {
            id,
            text: word.text,
            wordBefore: wordAuditSnapshot(existing),
            wordAfter: wordAuditSnapshot(after),
          },
        ],
      },
    });
    return word;
  });
}
export async function deleteWord(id: number, actorId: number) {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE words, readings, senses, glosses, word_kanji, favorite_words IN ROW EXCLUSIVE MODE`;
      await tx.$executeRaw`SELECT id FROM words WHERE id = ${id} FOR UPDATE`;
      await tx.$executeRaw`SELECT "wordId" FROM word_kanji WHERE "wordId" = ${id} ORDER BY position FOR UPDATE`;
      await tx.$executeRaw`SELECT id FROM favorite_words WHERE "wordId" = ${id} ORDER BY id FOR UPDATE`;
      const before = await tx.word.findUnique({
        where: { id },
        select: {
          ...wordAuditSelect,
          _count: { select: { wordKanjis: true, favoriteWords: true } },
        },
      });
      if (!before) throw notFound(WORD_NOT_FOUND_MESSAGE);
      await tx.word.delete({ where: { id } });
      const { _count, ...snapshot } = before;
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "WORD_DELETE",
          changes: [
            {
              id,
              text: before.text,
              readingCount: before.readings.length,
              senseCount: before.senses.length,
              glossCount: before.senses.reduce(
                (sum, sense) => sum + sense.glosses.length,
                0,
              ),
              linkCount: _count.wordKanjis,
              favoriteCount: _count.favoriteWords,
              wordBefore: wordAuditSnapshot(snapshot),
            },
          ],
        },
      });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      throw notFound(WORD_NOT_FOUND_MESSAGE);
    }
    throw error;
  }
}

export async function bulkUpdateWordJlpt(
  { items, jlpt }: BulkJlptInput,
  actorId: number,
) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.word.updateMany({
      where: {
        OR: items.map(({ id, expectedJlpt }) => ({
          id,
          jlpt: invertWordJlpt(expectedJlpt),
        })),
      },
      data: { jlpt: invertWordJlpt(jlpt) },
    });
    if (count !== items.length) {
      throw conflict(
        "Danh sách đã thay đổi. Vui lòng tải lại và kiểm tra các mục đã chọn.",
      );
    }
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "WORD_BULK_JLPT",
        changes: items.map((item) => ({
          id: item.id,
          expectedJlpt: item.expectedJlpt,
          jlpt,
        })),
      },
    });
    return { matchedCount: count };
  });
}
