import type { PageMetadata } from "./pagination.js";
import { z } from "zod";
import { BULK_JLPT_LIMIT, bulkJlptSchema } from "./bulk-jlpt.js";

export const kanjiListQuerySchema = z.object({
  keyword: z.string().trim().max(100, "Từ khóa tối đa 100 ký tự").optional(),
  jlpt: z.coerce.number().int().min(1).max(5).optional(),
  page: z.coerce
    .number()
    .int("Số trang phải là số nguyên")
    .min(1, "Số trang phải lớn hơn hoặc bằng 1")
    .default(1),
  pageSize: z.coerce
    .number()
    .int("Kích thước trang phải là số nguyên")
    .min(1, "Kích thước trang phải lớn hơn hoặc bằng 1")
    .max(100, "Kích thước trang tối đa là 100")
    .default(20),
});

export type KanjiListQuery = z.infer<typeof kanjiListQuerySchema>;

export const kanjiQualityFilterSchema = z.enum([
  "missing-jlpt",
  "missing-grade",
  "missing-strokes",
  "missing-radical",
  "missing-vocabulary-links",
  "invalid-numeric-metadata",
]);

export const kanjiAdminListQuerySchema = kanjiListQuerySchema.extend({
  quality: kanjiQualityFilterSchema.optional(),
});

export type KanjiQualityFilter = z.infer<typeof kanjiQualityFilterSchema>;
export type KanjiAdminListQuery = z.infer<typeof kanjiAdminListQuerySchema>;

// The import format permits up to 100 strokes.
export const KANJI_IMPORT_MAX_STROKES = 100;

// Validates the :id route param of /api/kanji/:id.
export const kanjiIdParamSchema = z.object({
  id: z.coerce
    .number({ error: "ID Kanji không hợp lệ" })
    .int("ID Kanji không hợp lệ")
    .positive("ID Kanji không hợp lệ"),
});

export type KanjiListItem = {
  id: number;
  character: string;
  strokeCount: number | null;
  radical: string | null;
  // 1 = N1 (hardest) … 5 = N5 (easiest).
  jlpt: number | null;
  createdAt: string;
};

export type KanjiListResponse = {
  kanji: KanjiListItem[];
  total: number;
  page: number;
  pageSize: number;
};

// Exactly one Han character (also matches radical forms such as 氵).
const singleHanCharacter = /^\p{Script=Han}$/u;

// Shared by the add/edit forms (US-22, US-23) and the API; optional fields use null when empty.
export const kanjiInputSchema = z.object({
  character: z
    .string({ error: "Vui lòng nhập chữ Kanji" })
    .trim()
    .min(1, "Vui lòng nhập chữ Kanji")
    .regex(singleHanCharacter, "Chữ Kanji phải là đúng 1 chữ Hán"),
  jlpt: z
    .number({ error: "Vui lòng chọn cấp độ JLPT" })
    .int("Cấp độ JLPT không hợp lệ")
    .min(1, "Cấp độ JLPT không hợp lệ")
    .max(5, "Cấp độ JLPT không hợp lệ"),
  strokeCount: z
    .number({ error: "Số nét phải là số" })
    .int("Số nét phải là số nguyên")
    .min(1, "Số nét phải từ 1 đến 84")
    .max(84, "Số nét phải từ 1 đến 84")
    .nullable()
    .optional(),
  radical: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập bộ thủ")
    .max(10, "Bộ thủ tối đa 10 ký tự")
    .regex(/^\p{Script=Han}+$/u, "Bộ thủ phải là chữ Hán tự"),
});

export type KanjiInput = z.input<typeof kanjiInputSchema>;

export type KanjiResponse = {
  kanji: KanjiListItem;
};

export type KanjiDetailWord = {
  id: number;
  text: string;
  jlpt: number | null;
  readings: string[];
  meanings: string[];
};

export type KanjiDetail = Omit<KanjiListItem, "createdAt"> & {
  grade: number | null;
  createdAt: string;
  words: KanjiDetailWord[];
};

export type KanjiDetailResponse = {
  kanji: KanjiDetail;
};

export type KanjiAdminListItem = KanjiListItem & { grade: number | null };
export type KanjiAdminListResponse = Omit<KanjiListResponse, "kanji"> & {
  kanji: KanjiAdminListItem[];
};

export const KANJI_GRADE_OPTIONS = [
  { value: 1, label: "Lớp 1" },
  { value: 2, label: "Lớp 2" },
  { value: 3, label: "Lớp 3" },
  { value: 4, label: "Lớp 4" },
  { value: 5, label: "Lớp 5" },
  { value: 6, label: "Lớp 6" },
  { value: 8, label: "Jōyō — trung học cơ sở (8)" },
  { value: 9, label: "Jinmeiyō — chữ dùng trong tên (9)" },
  { value: 10, label: "Jinmeiyō — dạng biến thể (10)" },
] as const;

export function isKanjiGrade(value: number): boolean {
  return KANJI_GRADE_OPTIONS.some((option) => option.value === value);
}

function kanjiBulkItems() {
  return z
    .array(
      z.strictObject({
        id: z.number().int().min(1).max(2147483647),
        expected: z.number().int().min(-2147483648).max(2147483647).nullable(),
      }),
    )
    .min(1)
    .max(BULK_JLPT_LIMIT)
    .refine(
      (items) => new Set(items.map(({ id }) => id)).size === items.length,
      "Danh sách có mục trùng lặp.",
    );
}

export const kanjiBulkMetadataSchema = z.discriminatedUnion("field", [
  z.strictObject({
    field: z.literal("jlpt"),
    items: kanjiBulkItems(),
    value: bulkJlptSchema,
  }),
  z.strictObject({
    field: z.literal("grade"),
    items: kanjiBulkItems(),
    value: z.number().int().refine(isKanjiGrade).nullable(),
  }),
]);

export type KanjiBulkMetadataInput = z.infer<typeof kanjiBulkMetadataSchema>;

export const kanjiBulkDeleteSelectionSchema = z.object({
  ids: z
    .array(z.number().int().positive().max(2147483647))
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "Mã Kanji bị trùng"),
});
export const kanjiBulkDeleteApplySchema = kanjiBulkDeleteSelectionSchema.extend(
  { token: z.string().min(1).max(256) },
);
export type KanjiBulkDeletePreview = {
  token: string;
  items: { id: number; character: string; linkCount: number }[];
  linkCount: number;
};

export type KanjiDetailPageResponse = KanjiDetailResponse & PageMetadata;
