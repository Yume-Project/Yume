import { prisma } from "../../lib/prisma.js";
import { badRequest, conflict, notFound } from "../../errors.js";
import {
  BULK_JLPT_LIMIT,
  CATALOG_PAGE_SIZE,
  type BulkJlptInput,
  type ReadingAdminListQuery,
  type ReadingInput,
  type ReadingQualityFilter,
} from "@app/shared";
import { Prisma } from "../../../generated/prisma/client.js";

const readingListSelect = { id: true, title: true, jlpt: true } as const;
const readingListOrder: Prisma.ReadingPassageOrderByWithRelationInput[] = [
  { jlpt: "asc" },
  { title: "asc" },
  { id: "asc" },
];

function makeReadingExcerpt(content: string) {
  const text = content.trim().replace(/\s+/gu, " ");
  const excerpt = text.match(/^.{0,160}/u)?.[0] ?? "";
  return excerpt.length < text.length ? `${excerpt.trimEnd()}…` : excerpt;
}

export async function listReadingPassages(
  includeExcerpt = false,
  { page = 1, jlpt }: { page?: number; jlpt?: number } = {},
) {
  const pageSize = CATALOG_PAGE_SIZE;
  const where = jlpt === undefined ? {} : { jlpt };
  const [passages, total] = await prisma.$transaction([
    prisma.readingPassage.findMany({
      where,
      select: {
        ...readingListSelect,
        ...(includeExcerpt && { content: true }),
      },
      orderBy: readingListOrder,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.readingPassage.count({ where }),
  ]);
  return {
    passages: includeExcerpt ? passages.map(withExcerpt) : passages,
    total,
    page,
    pageSize,
  };
}

function withExcerpt({
  content,
  ...passage
}: {
  content: string;
  id: number;
  title: string;
  jlpt: number | null;
}) {
  return { ...passage, excerpt: makeReadingExcerpt(content) };
}

export async function listAdminReadingPassages({
  page,
  jlpt,
  quality,
}: ReadingAdminListQuery) {
  if (quality) return listReadingQualityPage(page, jlpt, quality);

  const pageSize = BULK_JLPT_LIMIT;
  const where = jlpt === undefined ? {} : { jlpt };
  const [passages, total] = await prisma.$transaction([
    prisma.readingPassage.findMany({
      where,
      select: { ...readingListSelect, content: true },
      orderBy: readingListOrder,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.readingPassage.count({ where }),
  ]);

  return { passages: passages.map(withExcerpt), total, page, pageSize };
}

const nonWhitespace = "[^[:space:]\u3000]";
const edgeWhitespace = "^[[:space:]\u3000]+|[[:space:]\u3000]+$";

const qualityCounts = {
  "missing-translation": Prisma.sql`CASE WHEN coalesce(passage.translation, '') !~ ${nonWhitespace} THEN 1 ELSE 0 END`,
  "missing-questions": Prisma.sql`CASE WHEN NOT EXISTS (
    SELECT 1 FROM reading_questions question WHERE question."passageId" = passage.id
  ) THEN 1 ELSE 0 END`,
  "invalid-answer-index": Prisma.sql`(
    SELECT count(*)::integer FROM reading_questions question
    WHERE question."passageId" = passage.id
      AND (question."correctIndex" < 0 OR question."correctIndex" >= cardinality(question.options))
  )`,
  "duplicate-answer-options": Prisma.sql`(
    SELECT count(*)::integer FROM reading_questions question
    WHERE question."passageId" = passage.id AND EXISTS (
      SELECT 1 FROM unnest(question.options) AS answer(option)
      GROUP BY regexp_replace(answer.option, ${edgeWhitespace}, '', 'g')
      HAVING count(*) > 1
    )
  )`,
} satisfies Record<ReadingQualityFilter, Prisma.Sql>;

async function listReadingQualityPage(
  page: number,
  jlpt: number | undefined,
  quality: ReadingQualityFilter,
) {
  const pageSize = BULK_JLPT_LIMIT;
  const level =
    jlpt === undefined
      ? Prisma.empty
      : Prisma.sql`WHERE passage.jlpt = ${jlpt}`;
  const [result] = await prisma.$queryRaw<
    {
      total: number;
      passages: {
        id: number;
        title: string;
        jlpt: number | null;
        content: string;
        qualityIssueCount: number;
      }[];
    }[]
  >`
    WITH checks AS (
      SELECT passage.id, passage.title, passage.jlpt, ${qualityCounts[quality]} AS issue_count
      FROM reading_passages passage
      ${level}
    ), matches AS (
      SELECT id, title, jlpt, issue_count FROM checks WHERE issue_count > 0
    ), page_rows AS (
      SELECT chosen.id, chosen.title, chosen.jlpt, passage.content,
        chosen.issue_count AS "qualityIssueCount"
      FROM (
        SELECT id, title, jlpt, issue_count FROM matches
        ORDER BY jlpt ASC, title ASC, id ASC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      ) chosen
      JOIN reading_passages passage ON passage.id = chosen.id
    )
    SELECT (SELECT count(*)::integer FROM matches) AS total,
      COALESCE(json_agg(page_rows ORDER BY jlpt ASC, title ASC, id ASC), '[]'::json) AS passages
    FROM page_rows
  `;

  return {
    passages: result.passages.map(({ qualityIssueCount, ...passage }) => ({
      ...withExcerpt(passage),
      qualityIssueCount,
    })),
    total: result.total,
    page,
    pageSize,
  };
}

export async function bulkUpdateReadingJlpt(
  { items, jlpt }: BulkJlptInput,
  actorId: number,
) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.readingPassage.updateMany({
      where: {
        OR: items.map(({ id, expectedJlpt }) => ({ id, jlpt: expectedJlpt })),
      },
      data: { jlpt },
    });
    if (count !== items.length) {
      throw conflict(
        "Danh sách đã thay đổi. Vui lòng tải lại và kiểm tra các mục đã chọn.",
      );
    }
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: "READING_BULK_JLPT",
        changes: items.map((item) => ({
          id: item.id,
          expectedJlpt: item.expectedJlpt,
          jlpt,
        })),
      },
    });
    return { matchedCount: count };
  });
}

export async function getReadingPassageById(id: number) {
  return prisma.readingPassage.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      content: true,
      translation: true,
      jlpt: true,
    },
  });
}

export async function getReadingPassageForEdit(id: number) {
  return prisma.readingPassage.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      content: true,
      translation: true,
      jlpt: true,
      questions: {
        select: {
          question: true,
          options: true,
          correctIndex: true,
          position: true,
        },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      },
    },
  });
}

// --- Quiz Services ---
export async function getReadingQuestionsByPassageId(passageId: number) {
  const passage = await prisma.readingPassage.findUnique({
    where: { id: passageId },
    select: { id: true },
  });
  if (!passage) return null;

  return prisma.readingQuestion.findMany({
    where: { passageId },
    select: { id: true, question: true, options: true, position: true },
    orderBy: { position: "asc" },
  });
}

export async function submitReadingQuiz(
  userId: number,
  passageId: number,
  timeSpent: number,
  answers: { questionId: number; selectedOption: number }[],
) {
  return prisma.$transaction(async (tx) => {
    // Take write-intent table locks before the passage lock, matching bulk
    // deletion's table order so a protected deletion cannot deadlock submission.
    await tx.$executeRaw`LOCK TABLE reading_passages, reading_questions, reading_results, reading_result_details IN ROW EXCLUSIVE MODE`;
    // A passage update/replacement or deletion must wait until results commit.
    await tx.$queryRaw`SELECT id FROM reading_passages WHERE id = ${passageId} FOR SHARE`;
    const questions = await tx.readingQuestion.findMany({
      where: { passageId },
    });
    const currentIds = new Set(questions.map((question) => question.id));
    if (answers.some((answer) => !currentIds.has(answer.questionId))) {
      throw conflict(
        "Câu hỏi đã thay đổi. Vui lòng tải lại bài đọc và làm lại.",
      );
    }
    if (questions.length === 0) throw notFound("Bài đọc chưa có câu hỏi.");

    const totalCount = questions.length;
    if (answers.length !== totalCount)
      throw badRequest(`Vui lòng trả lời đủ ${totalCount} câu hỏi.`);

    const uniqueIds = new Set(answers.map((a) => a.questionId));
    if (uniqueIds.size !== totalCount)
      throw badRequest("Dữ liệu câu trả lời bị trùng lặp.");

    const answerMap = new Map(
      answers.map((a) => [a.questionId, a.selectedOption]),
    );
    let correctCount = 0;
    const detailsData: {
      questionId: number;
      selectedOption: number;
      isCorrect: boolean;
    }[] = [];

    for (const q of questions) {
      const selectedOption = answerMap.get(q.id);
      if (selectedOption === undefined)
        throw badRequest("Danh sách câu trả lời không khớp với bài đọc.");
      if (selectedOption < 0 || selectedOption >= q.options.length)
        throw badRequest("Lựa chọn câu trả lời không hợp lệ.");

      const isCorrect = q.correctIndex === selectedOption;
      if (isCorrect) correctCount++;
      detailsData.push({ questionId: q.id, selectedOption, isCorrect });
    }

    const score = Number(((correctCount / totalCount) * 10).toFixed(2));

    const readingResult = await tx.readingResult.create({
      data: { userId, passageId, score, correctCount, totalCount, timeSpent },
    });

    await tx.readingResultDetail.createMany({
      data: detailsData.map((d) => ({
        resultId: readingResult.id,
        questionId: d.questionId,
        selectedOption: d.selectedOption,
        isCorrect: d.isCorrect,
      })),
    });

    return { result: readingResult, details: detailsData };
  });
}

export async function getReadingResultById(resultId: number, userId: number) {
  const result = await prisma.readingResult.findUnique({
    where: { id: resultId },
    include: {
      passage: { select: { id: true, title: true, jlpt: true } },
      details: {
        include: {
          question: {
            select: {
              id: true,
              question: true,
              options: true,
              correctIndex: true,
              position: true,
            },
          },
        },
        orderBy: { question: { position: "asc" } },
      },
    },
  });

  if (!result) throw notFound("Không tìm thấy kết quả.");
  if (result.userId !== userId) throw notFound("Không tìm thấy kết quả.");
  return result;
}

// --- Admin Services ---
export async function createReading(data: ReadingInput) {
  const existing = await prisma.readingPassage.findFirst({
    where: { title: data.title },
  });
  if (existing) throw new Error("Bài đọc đã tồn tại");

  return prisma.readingPassage.create({
    data: {
      title: data.title,
      content: data.content,
      translation: data.translation ?? null,
      jlpt: data.jlpt ?? null,
      questions: {
        create: data.questions.map((q) => ({
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          position: q.position,
        })),
      },
    },
    include: { questions: true },
  });
}

export async function updateReading(
  id: number,
  data: ReadingInput,
  preserveQuestions = false,
) {
  return prisma.readingPassage.update({
    where: { id },
    data: {
      title: data.title,
      content: data.content,
      translation: data.translation ?? null,
      jlpt: data.jlpt ?? null,
      ...(!preserveQuestions && {
        questions: {
          deleteMany: {},
          create: data.questions.map((q) => ({
            question: q.question,
            options: q.options,
            correctIndex: q.correctIndex,
            position: q.position,
          })),
        },
      }),
    },
    include: { questions: true },
  });
}

export async function deleteReading(id: number) {
  return prisma.readingPassage.delete({ where: { id } });
}
