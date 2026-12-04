import {
  BULK_JLPT_LIMIT,
  invertWordJlpt,
  type WordQualityFilter,
  type WordQualityQuery,
  type BulkJlptInput,
  type WordListQuery,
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

export type WordLookup = {
  id: number;
  text: string;
  jlpt: number | null;
  kana: string | null;
  romaji: string | null;
  senses: {
    position: number;
    partOfSpeech: string[];
    meanings: string[];
  }[];
};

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
} satisfies Record<WordQualityFilter, Prisma.WordWhereInput>;

export function listWordsByQuality({ quality, q, page }: WordQualityQuery) {
  return queryWords(
    { q, page, pageSize: BULK_JLPT_LIMIT },
    wordQualityConditions[quality],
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
export async function createWord(data: CreateWordInput) {
  return prisma.word.create({
    data: {
      text: data.text,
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
              text: g.text,
            })),
          },
        })),
      },
    },
    select: wordSelect,
  });
}
export async function updateWord(id: number, data: CreateWordInput) {
  const existing = await prisma.word.findUnique({ where: { id } });
  if (!existing) {
    throw notFound(WORD_NOT_FOUND_MESSAGE);
  }

  return prisma.word.update({
    where: { id },
    data: {
      text: data.text,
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
              text: g.text,
            })),
          },
        })),
      },
    },
    select: wordSelect,
  });
}
export async function deleteWord(id: number) {
  try {
    await prisma.word.delete({
      where: { id },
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

export async function bulkUpdateWordJlpt({ items, jlpt }: BulkJlptInput) {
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
    return { matchedCount: count };
  });
}
