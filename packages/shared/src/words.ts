import { z } from "zod";
import { BULK_JLPT_LIMIT } from "./bulk-jlpt.js";

export const wordListQuerySchema = z.object({
  q: z.string().trim().default(""),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const wordQualityFilterSchema = z.enum([
  "unclassified-jlpt",
  "missing-vietnamese-gloss",
  "missing-reading",
  "invalid-primary-reading",
  "duplicate-spelling",
]);

export const wordQualityQuerySchema = wordListQuerySchema
  .pick({ q: true, page: true })
  .extend({
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(Math.floor(2147483647 / BULK_JLPT_LIMIT))
      .default(1),
    quality: wordQualityFilterSchema,
  });

export type WordQualityFilter = z.infer<typeof wordQualityFilterSchema>;
export type WordQualityQuery = z.infer<typeof wordQualityQuerySchema>;

export const wordIdSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export type WordListQuery = z.infer<typeof wordListQuerySchema>;
export type WordIdParams = z.infer<typeof wordIdSchema>;

export type WordLookup = {
  id: number;
  text: string;
  jlpt: number | null;
  kana: string | null;
  romaji: string | null;
  primaryReadingReview?: { markedCount: number; hasBlankPrimary: boolean };
  senses: {
    position: number;
    partOfSpeech: string[];
    meanings: string[];
  }[];
};

export type WordListResponse = {
  words: WordLookup[];
  total: number;
  page: number;
  pageSize: number;
};

export type WordDetailResponse = {
  word: WordLookup;
};
export const createWordSchema = z.object({
  text: z.string().trim().min(1, "Vui lòng nhập từ vựng"),
  jlpt: z.coerce.number().int().min(1).max(5).optional().nullable(),
  readings: z
    .array(
      z.object({
        kana: z.string().trim().min(1, "Vui lòng nhập cách đọc"),
        isPrimary: z.boolean().default(false),
      }),
    )
    .min(1, "Phải có ít nhất 1 cách đọc"),
  senses: z
    .array(
      z.object({
        partOfSpeech: z.array(z.string()).default([]),
        position: z.number().int().min(1),
        glosses: z
          .array(
            z.object({
              lang: z.string().default("vi"),
              source: z.string().optional(),
              text: z.string().trim().min(1, "Vui lòng nhập nghĩa"),
            }),
          )
          .min(1, "Phải có ít nhất 1 nghĩa"),
      }),
    )
    .min(1, "Phải có ít nhất 1 nghĩa"),
});

export type CreateWordInput = z.infer<typeof createWordSchema>;

// Vocabulary stores rank in reverse order. This conversion works in both directions.
export function invertWordJlpt(level: number | null): number | null {
  return level === null ? null : 6 - level;
}

export const wordBulkDeleteSelectionSchema = z.object({
  ids: z
    .array(z.number().int().positive().max(2147483647))
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "Mã từ vựng bị trùng"),
});
export const wordBulkDeleteApplySchema = wordBulkDeleteSelectionSchema.extend({
  token: z.string().min(1).max(256),
});
export type WordBulkDeletePreview = {
  token: string;
  items: {
    id: number;
    text: string;
    readingCount: number;
    senseCount: number;
    glossCount: number;
    linkCount: number;
    favoriteCount: number;
  }[];
  favoriteCount: number;
};

export type WordEditResponse = { word: CreateWordInput & { id: number } };
