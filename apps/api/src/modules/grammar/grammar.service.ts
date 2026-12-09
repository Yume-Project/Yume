import { prisma } from "../../lib/prisma.js";
import { badRequest, conflict, notFound } from "../../errors.js";
import type {
  GrammarAdminListQuery,
  GrammarBulkJlptInput,
  GrammarListResponse,
  GrammarQualityFilter,
  GrammarCreateInput,
  GrammarListQuery,
  GrammarUpdateInput,
} from "@app/shared";
import { Prisma } from "../../../generated/prisma/client.js";

const GRAMMAR_NOT_FOUND_MESSAGE = "Không tìm thấy ngữ pháp";

const grammarListSelect = {
  id: true,
  title: true,
  pattern: true,
  meaning: true,
  jlpt: true,
} satisfies Prisma.GrammarSelect;

const grammarAdminDetailSelect = {
  ...grammarListSelect,
  examples: {
    select: {
      id: true,
      japanese: true,
      reading: true,
      english: true,
      position: true,
    },
    orderBy: { position: "asc" },
  },
} satisfies Prisma.GrammarSelect;

export async function createGrammar(data: GrammarCreateInput, actorId: number) {
  const examples = data.examples ?? [];

  return prisma.$transaction(async (tx) => {
    const grammar = await tx.grammar.create({
      data: {
        title: data.title,
        pattern: data.pattern,
        meaning: data.meaning,
        jlpt: data.jlpt,
        ...(examples.length > 0 && {
          examples: {
            create: examples.map((example, index) => ({
              japanese: example.japanese,
              reading: example.reading ?? null,
              english: example.vietnamese,
              position: index + 1,
            })),
          },
        }),
      },
      select: grammarListSelect,
    });
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "GRAMMAR_CREATE",
        changes: [
          {
            id: grammar.id,
            title: grammar.title,
            pattern: grammar.pattern,
            exampleCount: examples.length,
            after: {
              ...grammar,
              examples: examples.map((example, index) => ({
                japanese: example.japanese,
                reading: example.reading ?? null,
                vietnamese: example.vietnamese,
                position: index + 1,
              })),
            },
          },
        ],
      },
    });
    return grammar;
  });
}

function buildWhere({
  keyword,
  jlpt,
}: GrammarListQuery): Prisma.GrammarWhereInput {
  const where: Prisma.GrammarWhereInput = {};

  if (keyword) {
    where.OR = [
      { title: { contains: keyword, mode: "insensitive" } },
      { pattern: { contains: keyword, mode: "insensitive" } },
      { meaning: { contains: keyword, mode: "insensitive" } },
    ];
  }

  if (jlpt) {
    where.jlpt = jlpt;
  }

  return where;
}

export async function listGrammars(query: GrammarListQuery) {
  const where = buildWhere(query);

  const [grammars, total] = await prisma.$transaction([
    prisma.grammar.findMany({
      where,
      select: grammarListSelect,
      orderBy: [{ jlpt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.grammar.count({ where }),
  ]);

  return {
    grammars,
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

const nonWhitespace = "[^[:space:]\u3000]";

const qualityConditions = {
  "missing-explanation": Prisma.sql`grammar.meaning !~ ${nonWhitespace}`,
  "missing-examples": Prisma.sql`NOT EXISTS (
    SELECT 1 FROM grammar_examples example WHERE example."grammarId" = grammar.id
  )`,
  // The legacy English column stores Vietnamese example translations.
  "missing-example-translation": Prisma.sql`EXISTS (
    SELECT 1 FROM grammar_examples example
    WHERE example."grammarId" = grammar.id AND example.english !~ ${nonWhitespace}
  )`,
  "duplicate-pattern": Prisma.sql`grammar.pattern ~ ${nonWhitespace} AND EXISTS (
    SELECT 1 FROM grammars peer WHERE peer.pattern = grammar.pattern AND peer.id <> grammar.id
  )`,
} satisfies Record<GrammarQualityFilter, Prisma.Sql>;

export async function listAdminGrammars({
  quality,
  ...query
}: GrammarAdminListQuery) {
  if (!quality) return listGrammars(query);

  const { keyword, jlpt, page, pageSize } = query;
  const pattern = `%${keyword ?? ""}%`;
  const search = keyword
    ? Prisma.sql`AND (
    grammar.title ILIKE ${pattern} OR grammar.pattern ILIKE ${pattern} OR grammar.meaning ILIKE ${pattern}
  )`
    : Prisma.empty;
  const level =
    jlpt === undefined ? Prisma.empty : Prisma.sql`AND grammar.jlpt = ${jlpt}`;

  const [result] = await prisma.$queryRaw<
    Pick<GrammarListResponse, "grammars" | "total">[]
  >`
    WITH matches AS (
      SELECT grammar.id, grammar.jlpt
      FROM grammars grammar
      WHERE ${qualityConditions[quality]} ${search} ${level}
    ), page_rows AS (
      SELECT grammar.id, grammar.title, grammar.pattern, grammar.meaning, grammar.jlpt
      FROM (
        SELECT id FROM matches ORDER BY jlpt DESC NULLS LAST, id ASC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      ) chosen
      JOIN grammars grammar ON grammar.id = chosen.id
    )
    SELECT
      (SELECT count(*)::integer FROM matches) AS total,
      COALESCE(json_agg(page_rows ORDER BY jlpt DESC NULLS LAST, id ASC), '[]'::json) AS grammars
    FROM page_rows
  `;

  return { ...result, page, pageSize };
}

export async function getGrammarById(id: number) {
  const grammar = await prisma.grammar.findUnique({
    where: { id },
    select: grammarListSelect,
  });

  if (!grammar) {
    throw notFound(GRAMMAR_NOT_FOUND_MESSAGE);
  }

  return grammar;
}

export async function getAdminGrammarById(id: number) {
  const grammar = await prisma.grammar.findUnique({
    where: { id },
    select: grammarAdminDetailSelect,
  });

  if (!grammar) {
    throw notFound(GRAMMAR_NOT_FOUND_MESSAGE);
  }

  return mapAdminGrammarExamples(grammar);
}

export async function updateGrammar(
  id: number,
  input: GrammarUpdateInput,
  actorId: number,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE grammars, grammar_examples IN ROW EXCLUSIVE MODE`;
    await tx.$executeRaw`SELECT id FROM grammars WHERE id = ${id} FOR UPDATE`;
    const current = await tx.grammar.findUnique({
      where: { id },
      select: grammarAdminDetailSelect,
    });
    if (!current) {
      throw notFound(GRAMMAR_NOT_FOUND_MESSAGE);
    }

    const currentById = new Map(
      current.examples.map((example) => [example.id, example]),
    );

    const currentExampleIds = new Set(
      current.examples.map((example) => example.id),
    );
    const submittedExistingIds = (input.examples ?? [])
      .map((example) => example.id)
      .filter((exampleId): exampleId is number => exampleId !== undefined);

    if (
      submittedExistingIds.some(
        (exampleId) => !currentExampleIds.has(exampleId),
      )
    ) {
      throw badRequest("Ví dụ không thuộc dữ liệu ngữ pháp này");
    }

    const data: Prisma.GrammarUpdateInput = {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.pattern !== undefined && { pattern: input.pattern }),
      ...(input.meaning !== undefined && { meaning: input.meaning }),
      ...(input.jlpt !== undefined && { jlpt: input.jlpt }),
      ...(input.examples !== undefined && {
        examples: {
          deleteMany:
            submittedExistingIds.length > 0
              ? { id: { notIn: submittedExistingIds } }
              : {},
          update: input.examples.flatMap((example, position) => {
            if (example.id === undefined) return [];

            const original = currentById.get(example.id)!;
            const japaneseChanged = original.japanese !== example.japanese;
            const originalReading = original.reading ?? null;

            const readingUpdate =
              example.reading === undefined
                ? japaneseChanged
                  ? null
                  : undefined
                : japaneseChanged && example.reading === originalReading
                  ? null
                  : example.reading;

            return [
              {
                where: { id: example.id },
                data: {
                  japanese: example.japanese,
                  reading: readingUpdate,
                  english: example.vietnamese,
                  position: position + 1,
                },
              },
            ];
          }),
          create: input.examples.flatMap((example, position) =>
            example.id !== undefined
              ? []
              : [
                  {
                    japanese: example.japanese,
                    reading: example.reading ?? null,
                    english: example.vietnamese,
                    position: position + 1,
                  },
                ],
          ),
        },
      }),
    };

    const grammar = await tx.grammar.update({
      where: { id },
      data,
      select: grammarAdminDetailSelect,
    });

    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "GRAMMAR_UPDATE",
        changes: [
          {
            id: grammar.id,
            title: grammar.title,
            pattern: grammar.pattern,
            before: mapAdminGrammarExamples(current),
            after: mapAdminGrammarExamples(grammar),
          },
        ],
      },
    });
    return mapAdminGrammarExamples(grammar);
  });
}

// Examples of one grammar, in the order chosen by the admin (US-29).
export async function getGrammarExamples(id: number) {
  const grammar = await prisma.grammar.findUnique({
    where: { id },
    select: {
      examples: {
        select: { id: true, japanese: true, english: true },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      },
    },
  });

  if (!grammar) {
    throw notFound(GRAMMAR_NOT_FOUND_MESSAGE);
  }

  return grammar.examples.map(({ english, ...example }) => ({
    ...example,
    vietnamese: english,
  }));
}

export async function deleteGrammar(id: number, actorId: number) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE grammars, grammar_examples IN ROW EXCLUSIVE MODE`;
    await tx.$executeRaw`SELECT id FROM grammars WHERE id = ${id} FOR UPDATE`;
    const grammar = await tx.grammar.findUnique({
      where: { id },
      select: grammarAdminDetailSelect,
    });
    if (!grammar) throw notFound(GRAMMAR_NOT_FOUND_MESSAGE);
    await tx.grammar.delete({ where: { id } });
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "GRAMMAR_DELETE",
        changes: [
          {
            id,
            title: grammar.title,
            pattern: grammar.pattern,
            exampleCount: grammar.examples.length,
            before: mapAdminGrammarExamples(grammar),
          },
        ],
      },
    });
  });
}

function mapAdminGrammarExamples<
  T extends { examples: Array<{ english: string }> },
>(grammar: T) {
  return {
    ...grammar,
    examples: grammar.examples.map(({ english, ...example }) => ({
      ...example,
      vietnamese: english,
    })),
  };
}

export async function bulkUpdateGrammarJlpt(
  input: GrammarBulkJlptInput,
  actorId: number,
) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.grammar.updateMany({
      where: {
        OR: input.items.map(({ id, expectedJlpt }) => ({
          id,
          jlpt: expectedJlpt,
        })),
      },
      data: { jlpt: input.jlpt },
    });

    if (count !== input.items.length) {
      throw conflict(
        "Danh sách đã thay đổi. Vui lòng tải lại và kiểm tra các mục đã chọn.",
      );
    }

    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "GRAMMAR_BULK_JLPT",
        changes: input.items.map((item) => ({
          id: item.id,
          expectedJlpt: item.expectedJlpt,
          jlpt: input.jlpt,
        })),
      },
    });
    return { matchedCount: count };
  });
}
