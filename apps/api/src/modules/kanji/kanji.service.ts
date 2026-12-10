import {
  KANJI_GRADE_OPTIONS,
  KANJI_IMPORT_MAX_STROKES,
  type KanjiAdminListQuery,
  type KanjiBulkMetadataInput,
  type KanjiListQuery,
  type KanjiQualityFilter,
} from "@app/shared";
import { Prisma } from "../../../generated/prisma/client.js";
import { conflict, notFound } from "../../errors.js";
import { prisma } from "../../lib/prisma.js";

const DUPLICATE_KANJI_MESSAGE = "Chữ Kanji này đã tồn tại trong hệ thống!";
const KANJI_NOT_FOUND_MESSAGE = "Không tìm thấy chữ Kanji này!";

type KanjiData = {
  character: string;
  jlpt: number;
  strokeCount?: number | null;
  radical?: string | null;
};

const kanjiListSelect = {
  id: true,
  character: true,
  strokeCount: true,
  radical: true,
  jlpt: true,
  createdAt: true,
} as const;

const kanjiDetailSelect = {
  id: true,
  character: true,
  strokeCount: true,
  radical: true,
  jlpt: true,
  grade: true,
  createdAt: true,
  wordKanjis: {
    select: {
      word: {
        select: {
          id: true,
          text: true,
          jlpt: true,
          readings: {
            select: { kana: true, isPrimary: true },
            orderBy: [{ isPrimary: "desc" }, { id: "asc" }],
          },
          senses: {
            select: {
              glosses: {
                where: { lang: "vi" },
                select: { text: true },
                orderBy: { id: "asc" },
              },
            },
            orderBy: [{ position: "asc" }, { id: "asc" }],
          },
        },
      },
    },
    orderBy: [
      { word: { text: "asc" } },
      { wordId: "asc" },
      { position: "asc" },
    ],
  },
} satisfies Prisma.KanjiSelect;

type KanjiDetailRecord = Prisma.KanjiGetPayload<{
  select: typeof kanjiDetailSelect;
}>;

function isPrismaError(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

function toKanjiRow(data: KanjiData) {
  return {
    character: data.character,
    jlpt: data.jlpt,
    strokeCount: data.strokeCount ?? null,
    radical: data.radical ?? null,
  };
}

export function listKanji(query: KanjiListQuery) {
  return listKanjiRows(query, kanjiListSelect);
}

const qualityConditions = {
  "missing-jlpt": { jlpt: null },
  "missing-grade": { grade: null },
  "missing-strokes": { strokeCount: null },
  "missing-radical": { OR: [{ radical: null }, { radical: "" }] },
  "missing-vocabulary-links": { wordKanjis: { none: {} } },
  "invalid-numeric-metadata": {
    OR: [
      { jlpt: { lt: 1 } },
      { jlpt: { gt: 5 } },
      { strokeCount: { lt: 1 } },
      { strokeCount: { gt: KANJI_IMPORT_MAX_STROKES } },
      {
        grade: {
          not: null,
          notIn: KANJI_GRADE_OPTIONS.map(({ value }) => value),
        },
      },
    ],
  },
} satisfies Record<KanjiQualityFilter, Prisma.KanjiWhereInput>;

export function listAdminKanji({ quality, ...query }: KanjiAdminListQuery) {
  return listKanjiRows(
    query,
    { ...kanjiListSelect, grade: true } as const,
    quality && qualityConditions[quality],
  );
}

async function listKanjiRows<Select extends Prisma.KanjiSelect>(
  { page, pageSize, keyword, jlpt }: KanjiListQuery,
  select: Select,
  quality?: Prisma.KanjiWhereInput,
) {
  const search: Prisma.KanjiWhereInput = {
    ...(keyword && {
      OR: [
        { character: { contains: keyword } },
        { radical: { contains: keyword } },
      ],
    }),
    ...(jlpt !== undefined && { jlpt }),
  };

  const where = quality ? { AND: [search, quality] } : search;

  const [kanji, total] = await prisma.$transaction([
    prisma.kanji.findMany({
      where,
      select,
      orderBy: { id: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.kanji.count({ where }),
  ]);

  return { kanji, total, page, pageSize };
}

export async function getKanjiById(id: number) {
  const kanji = await prisma.kanji.findUnique({
    where: { id },
    select: kanjiDetailSelect,
  });

  if (!kanji) {
    throw notFound(KANJI_NOT_FOUND_MESSAGE);
  }

  return toKanjiDetail(kanji);
}

function toKanjiDetail(kanji: KanjiDetailRecord) {
  const wordsById = new Map<
    number,
    {
      id: number;
      text: string;
      jlpt: number | null;
      readings: string[];
      meanings: string[];
    }
  >();

  for (const { word } of kanji.wordKanjis) {
    if (wordsById.has(word.id)) continue;

    wordsById.set(word.id, {
      id: word.id,
      text: word.text,
      jlpt: word.jlpt,
      readings: word.readings.map((reading) => reading.kana),
      meanings: word.senses.flatMap((sense) =>
        sense.glosses.map((gloss) => gloss.text),
      ),
    });
  }

  const { wordKanjis: _wordKanjis, ...detail } = kanji;
  return {
    ...detail,
    words: [...wordsById.values()],
  };
}

const kanjiAuditSelect = {
  id: true,
  character: true,
  jlpt: true,
  strokeCount: true,
  radical: true,
  grade: true,
} as const;
function kanjiAuditSnapshot(row: {
  character: string;
  jlpt: number | null;
  strokeCount: number | null;
  radical: string | null;
  grade?: number | null;
}) {
  return {
    character: row.character,
    jlpt: row.jlpt,
    strokeCount: row.strokeCount,
    radical: row.radical,
    grade: row.grade ?? null,
  };
}

export async function createKanji(data: KanjiData, actorId: number) {
  try {
    return await prisma.$transaction(async (tx) => {
      const kanji = await tx.kanji.create({
        data: toKanjiRow(data),
        select: kanjiListSelect,
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "KANJI_CREATE",
          changes: [
            {
              id: kanji.id,
              character: kanji.character,
              kanjiAfter: kanjiAuditSnapshot(kanji),
            },
          ],
        },
      });
      return kanji;
    });
  } catch (error) {
    // P2002 = unique constraint violation on kanji.character.
    if (isPrismaError(error, "P2002")) {
      throw conflict(DUPLICATE_KANJI_MESSAGE);
    }

    throw error;
  }
}

export async function updateKanji(
  id: number,
  data: KanjiData,
  actorId: number,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE kanji, word_kanji IN ROW EXCLUSIVE MODE`;
      await tx.$executeRaw`SELECT id FROM kanji WHERE id = ${id} FOR UPDATE`;
      const before = await tx.kanji.findUnique({
        where: { id },
        select: kanjiAuditSelect,
      });
      if (!before) throw notFound(KANJI_NOT_FOUND_MESSAGE);
      const kanji = await tx.kanji.update({
        where: { id },
        data: toKanjiRow(data),
        select: kanjiListSelect,
      });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "KANJI_UPDATE",
          changes: [
            {
              id,
              character: kanji.character,
              kanjiBefore: kanjiAuditSnapshot(before),
              kanjiAfter: kanjiAuditSnapshot({ ...kanji, grade: before.grade }),
            },
          ],
        },
      });
      return kanji;
    });
  } catch (error) {
    // P2025 = the row to update does not exist (e.g. deleted meanwhile).
    if (isPrismaError(error, "P2025")) {
      throw notFound(KANJI_NOT_FOUND_MESSAGE);
    }

    if (isPrismaError(error, "P2002")) {
      throw conflict(DUPLICATE_KANJI_MESSAGE);
    }

    throw error;
  }
}

// Deleting a kanji also removes its word_kanji links (onDelete: Cascade);
// the words themselves are kept.
export async function deleteKanji(id: number, actorId: number) {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE kanji, word_kanji IN ROW EXCLUSIVE MODE`;
      await tx.$executeRaw`SELECT id FROM kanji WHERE id = ${id} FOR UPDATE`;
      await tx.$executeRaw`SELECT "wordId" FROM word_kanji WHERE "kanjiId" = ${id} ORDER BY "wordId", position FOR UPDATE`;
      const before = await tx.kanji.findUnique({
        where: { id },
        select: {
          ...kanjiAuditSelect,
          wordKanjis: { select: { wordId: true, position: true } },
        },
      });
      if (!before) throw notFound(KANJI_NOT_FOUND_MESSAGE);
      await tx.kanji.delete({ where: { id } });
      await tx.adminAuditLog.create({
        data: {
          actorId,
          action: "KANJI_DELETE",
          changes: [
            {
              id,
              character: before.character,
              linkCount: before.wordKanjis.length,
              kanjiBefore: kanjiAuditSnapshot(before),
            },
          ],
        },
      });
    });
  } catch (error) {
    if (isPrismaError(error, "P2025")) {
      throw notFound(KANJI_NOT_FOUND_MESSAGE);
    }

    throw error;
  }
}

export async function bulkUpdateKanjiMetadata(
  input: KanjiBulkMetadataInput,
  actorId: number,
) {
  const { field, items, value } = input;
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.kanji.updateMany({
      where: {
        OR: items.map(({ id, expected }) =>
          field === "jlpt" ? { id, jlpt: expected } : { id, grade: expected },
        ),
      },
      data: field === "jlpt" ? { jlpt: value } : { grade: value },
    });
    if (count !== items.length) {
      throw conflict(
        "Danh sách đã thay đổi. Vui lòng tải lại và kiểm tra các mục đã chọn.",
      );
    }
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "KANJI_BULK_METADATA",
        changes: items.map((item) => ({
          id: item.id,
          field,
          expected: item.expected,
          value,
        })),
      },
    });
    return { matchedCount: count };
  });
}
