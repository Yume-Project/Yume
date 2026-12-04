import {
  CONTENT_IMPORT_KINDS,
  KANJI_IMPORT_MAX_STROKES,
  type ContentImportKind,
} from "@app/shared";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";

const nonemptyText = z
  .string()
  .trim()
  .min(1)
  .refine((value) => !value.includes("\0"), {
    message: "Text cannot contain a NUL character",
  });
const sourceIdSchema = nonemptyText.max(200);
const jlptSchema = z.enum(["N1", "N2", "N3", "N4", "N5"]).nullable();
const levels = { N1: 1, N2: 2, N3: 3, N4: 4, N5: 5 } as const;
const distinct = (values: string[]) => new Set(values).size === values.length;

const schemas = {
  kanji: z.strictObject({
    sourceId: sourceIdSchema,
    character: nonemptyText.regex(/^\p{Script=Han}$/u),
    strokeCount: z.int().positive().max(KANJI_IMPORT_MAX_STROKES).nullable(),
    radical: nonemptyText.nullable(),
    jlpt: jlptSchema,
    grade: z.int().positive().max(32767).nullable(),
  }),
  vocabulary: z.strictObject({
    sourceId: sourceIdSchema,
    text: nonemptyText,
    jlpt: jlptSchema,
    readings: z
      .array(z.strictObject({ kana: nonemptyText, isPrimary: z.boolean() }))
      .min(1)
      .refine((items) => items.filter((item) => item.isPrimary).length === 1, {
        message: "Exactly one primary reading is required",
      })
      .refine((items) => distinct(items.map((item) => item.kana)), {
        message: "Readings must be distinct",
      }),
    senses: z
      .array(
        z.strictObject({
          partOfSpeech: z.array(nonemptyText),
          glosses: z.array(nonemptyText).min(1),
        }),
      )
      .min(1),
  }),
  grammar: z.strictObject({
    sourceId: sourceIdSchema,
    title: nonemptyText,
    pattern: nonemptyText,
    meaning: nonemptyText,
    jlpt: jlptSchema,
    examples: z.array(
      z.strictObject({
        japanese: nonemptyText,
        reading: nonemptyText.nullable(),
        vietnamese: nonemptyText,
      }),
    ),
  }),
  reading: z.strictObject({
    sourceId: sourceIdSchema,
    title: nonemptyText,
    content: nonemptyText,
    translation: nonemptyText.nullable(),
    jlpt: jlptSchema,
    questions: z.array(
      z.strictObject({
        question: nonemptyText,
        options: z
          .array(nonemptyText)
          .length(4)
          .refine(distinct, { message: "Options must be distinct" }),
        correctIndex: z.int().min(0).max(3),
      }),
    ),
  }),
  flashcards: z.strictObject({
    sourceId: sourceIdSchema,
    name: nonemptyText,
    description: nonemptyText.nullable(),
    cards: z
      .array(
        z.strictObject({
          sourceId: sourceIdSchema,
          front: nonemptyText,
          back: nonemptyText,
        }),
      )
      .refine((items) => distinct(items.map((item) => item.sourceId)), {
        message: "Card source IDs must be distinct within the deck",
      }),
  }),
};

export const kinds = CONTENT_IMPORT_KINDS;
export type Kind = ContentImportKind;
type RecordFor<K extends Kind> = z.infer<(typeof schemas)[K]>;
export type Entry = {
  [K in Kind]: { kind: K; record: RecordFor<K>; line: number };
}[Kind];
export function level(value: z.infer<typeof jlptSchema>) {
  return value === null ? null : levels[value];
}

export function key(...parts: string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export function recordDigest(record: Entry["record"]) {
  return createHash("sha256").update(JSON.stringify(record)).digest("hex");
}

export type Candidate = {
  kind: Kind;
  sourceId: string;
  naturalKey: string;
  digest: string;
  line: number;
};

export function toCandidate({ kind, record, line }: Entry): Candidate {
  const naturalKey =
    "character" in record
      ? record.character
      : "text" in record
        ? record.text
        : "pattern" in record
          ? record.pattern
          : "title" in record
            ? record.title
            : record.name;
  return {
    kind,
    line,
    sourceId: record.sourceId,
    naturalKey,
    digest: recordDigest(record),
  };
}

const maxLineBytes = 2 * 1024 * 1024;

export class ImportLineError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(message);
  }
}

async function* readLines(path: string, onBytes?: (chunk: Buffer) => void) {
  let pending = Buffer.alloc(0);
  let line = 0;
  for await (const chunk of createReadStream(path)) {
    onBytes?.(chunk);
    const data = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    let start = 0;
    for (
      let end = data.indexOf(10);
      end !== -1;
      end = data.indexOf(10, start)
    ) {
      line++;
      if (end - start > maxLineBytes)
        throw new ImportLineError(line, "Dòng vượt quá 2 MiB.");
      yield { line, bytes: data.subarray(start, end) };
      start = end + 1;
    }
    pending = data.subarray(start);
    if (pending.length > maxLineBytes)
      throw new ImportLineError(line + 1, "Dòng vượt quá 2 MiB.");
  }
  if (pending.length) yield { line: line + 1, bytes: pending };
}

export async function* readImportEntries(
  kind: Kind,
  path: string,
  onBytes?: (chunk: Buffer) => void,
) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for await (const { line, bytes } of readLines(path, onBytes)) {
    let raw: string;
    try {
      raw = decoder.decode(bytes);
    } catch {
      yield { kind, line, error: "Mã hóa UTF-8 không hợp lệ." };
      continue;
    }
    if (!raw.trim()) continue;

    try {
      const record = schemas[kind].parse(JSON.parse(raw));
      yield { kind, record, line } as Entry;
    } catch (error) {
      if (error instanceof z.ZodError) {
        yield {
          kind,
          line,
          error: error.issues
            .slice(0, 5)
            .map(
              (issue) =>
                `${issue.path.join(".") || "record"}: ${issue.message}`,
            )
            .join("; "),
        };
      } else if (error instanceof SyntaxError) {
        yield { kind, line, error: "JSON không hợp lệ." };
      } else {
        throw error;
      }
    }
  }
}
