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
  "GRAMMAR_CREATE",
  "GRAMMAR_UPDATE",
  "GRAMMAR_DELETE",
  "KANJI_CREATE",
  "KANJI_UPDATE",
  "KANJI_DELETE",
  "WORD_CREATE",
  "WORD_UPDATE",
  "WORD_DELETE",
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
export type GrammarAuditSnapshot = {
  id: number;
  title: string;
  pattern: string;
  meaning: string;
  jlpt: number | null;
  examples?: {
    id?: number;
    japanese: string;
    reading: string | null;
    vietnamese: string;
    position: number;
  }[];
};
export type KanjiAuditSnapshot = {
  character: string;
  jlpt: number | null;
  strokeCount: number | null;
  radical: string | null;
  grade: number | null;
};
export type WordAuditSnapshot = {
  id: number;
  text: string;
  jlpt: number | null;
  readings: { kana: string; isPrimary: boolean }[];
  senses: {
    partOfSpeech: string[];
    position: number;
    glosses: { lang: string; text: string }[];
  }[];
};
export type AdminAuditChanges = {
  id: number;
  favoriteCount?: number;
  wordBefore?: WordAuditSnapshot;
  wordAfter?: WordAuditSnapshot;
  kanjiBefore?: KanjiAuditSnapshot;
  kanjiAfter?: KanjiAuditSnapshot;
  before?: GrammarAuditSnapshot;
  after?: GrammarAuditSnapshot;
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
