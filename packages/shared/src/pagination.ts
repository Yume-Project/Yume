import { z } from "zod";

export const CATALOG_PAGE_SIZE = 20;
export const CARD_PAGE_SIZE = 50;
export const pageQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(Math.floor(2147483647 / CARD_PAGE_SIZE))
    .default(1),
});
export type PageMetadata = { total: number; page: number; pageSize: number };
