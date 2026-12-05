import { z } from "zod";
export const adminAuditActionSchema = z.enum([
  "GRAMMAR_BULK_JLPT",
  "GRAMMAR_BULK_DELETE",
  "KANJI_BULK_METADATA",
  "KANJI_BULK_DELETE",
  "WORD_BULK_JLPT",
  "WORD_BULK_DELETE",
  "READING_BULK_JLPT",
  "READING_BULK_DELETE",
  "SHARED_DECK_BULK_DELETE",
  "WEB_IMPORT_BATCH",
]);
const date = z.iso.date().optional();
export const adminAuditQuerySchema = z
  .object({
    action: adminAuditActionSchema.optional(),
    actorId: z.coerce.number().int().positive().max(2147483647).optional(),
    from: date,
    to: date,
    page: z.coerce.number().int().min(1).max(1000000).default(1),
  })
  .refine(
    (input) => !input.from || !input.to || input.from <= input.to,
    "Khoảng ngày không hợp lệ.",
  );
export type AdminAuditQuery = z.infer<typeof adminAuditQuerySchema>;
export type AdminAuditChanges = {
  id: number;
  expectedJlpt?: number | null;
  jlpt?: number | null;
  title?: string;
  pattern?: string;
  exampleCount?: number;
  questionCount?: number;
  name?: string;
  cardCount?: number;
  runId?: string;
  contentTypes?: string[];
  imported?: number;
  skipped?: number;
  conflict?: number;
  recordCount?: number;
  character?: string;
  text?: string;
  readingCount?: number;
  senseCount?: number;
  glossCount?: number;
  linkCount?: number;
  field?: "jlpt" | "grade";
  expected?: number | null;
  value?: number | null;
}[];
export type AdminAuditResponse = {
  items: {
    id: string;
    actorId: number;
    action: string;
    changes: AdminAuditChanges;
    createdAt: string;
  }[];
  total: number;
  page: number;
  pageSize: number;
};
