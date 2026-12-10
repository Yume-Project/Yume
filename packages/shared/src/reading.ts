import { z } from "zod";
import { pageQuerySchema } from "./pagination.js";
import { BULK_JLPT_LIMIT } from "./bulk-jlpt.js";

export const readingQualityFilterSchema = z.enum([
  "missing-translation",
  "missing-questions",
  "invalid-answer-index",
  "duplicate-answer-options",
]);

export type ReadingQualityFilter = z.infer<typeof readingQualityFilterSchema>;

export const readingAdminListQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(Math.floor(2147483647 / BULK_JLPT_LIMIT))
    .default(1),
  jlpt: z.coerce.number().int().min(1).max(5).optional(),
  quality: readingQualityFilterSchema.optional(),
});

export type ReadingAdminListQuery = z.infer<typeof readingAdminListQuerySchema>;

export const readingInputSchema = z.object({
  title: z.string().trim().min(1, "Vui lòng nhập tiêu đề"),
  content: z.string().trim().min(1, "Vui lòng nhập nội dung tiếng Nhật"),
  translation: z.string().trim().optional().nullable(),
  jlpt: z.coerce.number().int().min(1).max(5).optional().nullable(),
  questions: z
    .array(
      z.object({
        question: z.string().trim().min(1, "Vui lòng nhập câu hỏi"),
        options: z
          .array(z.string())
          .length(4, "Phải có đúng 4 đáp án A, B, C, D"),
        correctIndex: z.coerce.number().int().min(0).max(3),
        position: z.number().int().min(1),
      }),
    )
    .optional()
    .default([]),
});

export type ReadingInput = z.infer<typeof readingInputSchema>;

export type ReadingQuestion = {
  id: number;
  question: string;
  options: string[];
  correctIndex: number;
  position: number;
};

export type ReadingPassage = {
  id: number;
  title: string;
  content: string;
  translation: string | null;
  jlpt: number | null;
  questions?: ReadingQuestion[];
  createdAt?: string;
  updatedAt?: string;
};

export const readingBulkDeleteSelectionSchema = z.object({
  ids: z
    .array(z.number().int().positive().max(2147483647))
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "Mã bài đọc bị trùng"),
});
export const readingBulkDeleteApplySchema =
  readingBulkDeleteSelectionSchema.extend({
    token: z.string().min(1).max(256),
  });
export type ReadingBulkDeletePreview = {
  token: string;
  items: {
    id: number;
    title: string;
    questionCount: number;
    resultCount: number;
  }[];
  resultCount: number;
};

export const readingListQuerySchema = pageQuerySchema.extend({
  jlpt: z.coerce.number().int().min(1).max(5).optional(),
  includeExcerpt: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
