import { z } from "zod";

export const BULK_JLPT_LIMIT = 20;
export const bulkJlptSchema = z.number().int().min(1).max(5).nullable();

export const bulkJlptInputSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: z.number().int().min(1).max(2147483647),
        expectedJlpt: bulkJlptSchema,
      }),
    )
    .min(1)
    .max(BULK_JLPT_LIMIT)
    .refine(
      (items) => new Set(items.map(({ id }) => id)).size === items.length,
      "Danh sách có mục trùng lặp.",
    ),
  jlpt: bulkJlptSchema,
});

export type BulkJlptInput = z.infer<typeof bulkJlptInputSchema>;
