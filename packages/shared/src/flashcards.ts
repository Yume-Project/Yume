import { z } from "zod";
import { pageQuerySchema, type PageMetadata } from "./pagination.js";

export const FLASHCARD_QUALITY_PAGE_SIZE = 20;
export const flashcardQualityFilterSchema = z.enum([
  "empty-deck",
  "incomplete-card",
  "duplicate-card",
]);

export const flashcardQualityQuerySchema = z.object({
  keyword: z.string().trim().max(120).default(""),
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(Math.floor(2147483647 / FLASHCARD_QUALITY_PAGE_SIZE))
    .default(1),
  quality: flashcardQualityFilterSchema,
});

export type FlashcardQualityFilter = z.infer<
  typeof flashcardQualityFilterSchema
>;
export type FlashcardQualityQuery = z.infer<typeof flashcardQualityQuerySchema>;

export type FlashcardDeckListItem = {
  id: number;
  name: string;
  description: string | null;
  visibility: "PERSONAL" | "SHARED";
  cardCount: number;
  qualityIssueCount?: number;
  canBulkDelete?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type FlashcardDeckListResponse = {
  decks: FlashcardDeckListItem[];
};

export type FlashcardQualityListResponse = FlashcardDeckListResponse & {
  total: number;
  page: number;
  pageSize: number;
};

export type FlashcardItem = {
  id: number;
  front: string;
  back: string;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type FlashcardDeckDetail = FlashcardDeckListItem & {
  cards: FlashcardItem[];
};

export type FlashcardDeckDetailResponse = {
  deck: FlashcardDeckDetail;
};

export const flashcardDeckIdParamSchema = z.object({
  deckId: z.coerce
    .number({ error: "Mã bộ flashcard không hợp lệ" })
    .int("Mã bộ flashcard không hợp lệ")
    .positive("Mã bộ flashcard không hợp lệ"),
});

export const flashcardCardParamsSchema = flashcardDeckIdParamSchema.extend({
  cardId: z.coerce
    .number({ error: "Mã flashcard không hợp lệ" })
    .int("Mã flashcard không hợp lệ")
    .positive("Mã flashcard không hợp lệ"),
});

export const flashcardDeckCreateInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên bộ flashcard")
    .max(120, "Tên bộ flashcard tối đa 120 ký tự"),
  description: z
    .string()
    .trim()
    .max(500, "Mô tả tối đa 500 ký tự")
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value)),
});

export const flashcardCardCreateInputSchema = z.object({
  front: z.string().trim().min(1, "Vui lòng nhập mặt trước flashcard"),
  back: z.string().trim().min(1, "Vui lòng nhập mặt sau flashcard"),
});

export const flashcardCardUpdateInputSchema = flashcardCardCreateInputSchema
  .partial()
  .refine((input) => Object.keys(input).length > 0, {
    message: "Cần cung cấp ít nhất một trường để cập nhật",
  });

export type FlashcardDeckCreateInput = z.input<
  typeof flashcardDeckCreateInputSchema
>;
export type FlashcardCardCreateInput = z.input<
  typeof flashcardCardCreateInputSchema
>;
export type FlashcardCardUpdateInput = z.input<
  typeof flashcardCardUpdateInputSchema
>;

export const sharedDeckDeleteSelectionSchema = z.object({
  ids: z
    .array(z.number().int().positive().max(2147483647))
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "Mã bộ thẻ bị trùng"),
});
export const sharedDeckDeleteApplySchema =
  sharedDeckDeleteSelectionSchema.extend({ token: z.string().min(1).max(256) });
export const sharedDeckDeleteCatalogSchema = flashcardQualityQuerySchema.extend(
  { quality: flashcardQualityFilterSchema.optional() },
);
export type SharedDeckDeletePreview = {
  token: string;
  items: { id: number; name: string; cardCount: number }[];
  cardCount: number;
};

export const flashcardListQuerySchema = pageQuerySchema.extend({
  keyword: z.string().trim().max(120).default(""),
  visibility: z.enum(["SHARED", "PERSONAL"]).optional(),
});
export type FlashcardListQuery = z.infer<typeof flashcardListQuerySchema>;
export type FlashcardDeckPageResponse = FlashcardDeckDetailResponse &
  PageMetadata;
export type FlashcardDeckListPageResponse = FlashcardDeckListResponse &
  PageMetadata;
