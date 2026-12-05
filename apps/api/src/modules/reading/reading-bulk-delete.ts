import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { conflict } from "../../errors.js";

const secret = randomBytes(32);
const stale = () =>
  conflict(
    "Dữ liệu đã thay đổi hoặc bản xem trước hết hạn. Vui lòng xem trước lại.",
  );

async function snapshot(tx: Prisma.TransactionClient, ids: number[]) {
  const rows = await tx.readingPassage.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    include: {
      questions: {
        orderBy: { id: "asc" },
        include: { resultDetails: { orderBy: { id: "asc" } } },
      },
      readingResults: {
        orderBy: { id: "asc" },
        include: { details: { orderBy: { id: "asc" } } },
      },
    },
  });
  if (rows.length !== ids.length) throw stale();
  return rows;
}
function signature(actor: number, expires: string, rows: unknown) {
  const digest = createHash("sha256")
    .update(JSON.stringify(rows))
    .digest("hex");
  return createHmac("sha256", secret)
    .update(`${actor}:${expires}:${digest}`)
    .digest("hex");
}
export async function previewReadingDeletion(actor: number, ids: number[]) {
  return prisma.$transaction(
    async (tx) => {
      const rows = await snapshot(tx, ids);
      const expires = String(Date.now() + 15 * 60 * 1000);
      const items = rows.map((row) => ({
        id: row.id,
        title: row.title,
        questionCount: row.questions.length,
        resultCount: new Set([
          ...row.readingResults.map((result) => result.id),
          ...row.questions.flatMap((question) =>
            question.resultDetails.map((detail) => detail.resultId),
          ),
        ]).size,
      }));
      return {
        token: `${expires}.${signature(actor, expires, rows)}`,
        items,
        resultCount: items.reduce((sum, item) => sum + item.resultCount, 0),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export async function applyReadingDeletion(
  actor: number,
  ids: number[],
  token: string,
) {
  const [expires, signed, extra] = token.split(".");
  if (
    extra !== undefined ||
    !expires ||
    !signed ||
    !/^\d+$/.test(expires) ||
    !/^[a-f0-9]{64}$/.test(signed) ||
    Number(expires) <= Date.now()
  )
    throw stale();
  return prisma.$transaction(async (tx) => {
    // Block concurrent passage/question/result writes until the reviewed snapshot is deleted.
    await tx.$executeRaw`LOCK TABLE reading_passages, reading_questions, reading_results, reading_result_details IN SHARE ROW EXCLUSIVE MODE`;
    if (Number(expires) <= Date.now()) throw stale();
    const rows = await snapshot(tx, ids);
    const expected = signature(actor, expires, rows);
    if (!timingSafeEqual(Buffer.from(signed), Buffer.from(expected)))
      throw stale();
    if (
      rows.some(
        (row) =>
          row.readingResults.length > 0 ||
          row.questions.some((question) => question.resultDetails.length > 0),
      )
    )
      throw conflict(
        "Không thể xóa: có bài đọc đã có kết quả học tập. Vui lòng bỏ các bài này khỏi lựa chọn.",
      );
    const result = await tx.readingPassage.deleteMany({
      where: { id: { in: ids } },
    });
    await tx.adminAuditLog.create({
      data: {
        actorId: actor,
        action: "READING_BULK_DELETE",
        changes: rows.map((row) => ({
          id: row.id,
          title: row.title,
          questionCount: row.questions.length,
        })),
      },
    });
    return { deletedCount: result.count };
  });
}
