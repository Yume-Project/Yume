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
  const rows = await tx.word.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    include: {
      readings: { orderBy: { id: "asc" } },
      senses: {
        orderBy: { id: "asc" },
        include: { glosses: { orderBy: { id: "asc" } } },
      },
      wordKanjis: { orderBy: { position: "asc" } },
      favoriteWords: { orderBy: { id: "asc" } },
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
export async function previewWordDeletion(actor: number, ids: number[]) {
  return prisma.$transaction(
    async (tx) => {
      const rows = await snapshot(tx, ids);
      const expires = String(Date.now() + 15 * 60 * 1000);
      const items = rows.map((row) => ({
        id: row.id,
        text: row.text,
        readingCount: row.readings.length,
        senseCount: row.senses.length,
        glossCount: row.senses.reduce(
          (sum, sense) => sum + sense.glosses.length,
          0,
        ),
        linkCount: row.wordKanjis.length,
        favoriteCount: row.favoriteWords.length,
      }));
      return {
        token: `${expires}.${signature(actor, expires, rows)}`,
        items,
        favoriteCount: items.reduce((sum, item) => sum + item.favoriteCount, 0),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export async function applyWordDeletion(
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
    // Block concurrent vocabulary/dependency writes until the reviewed snapshot is deleted.
    await tx.$executeRaw`LOCK TABLE words, readings, senses, glosses, word_kanji, favorite_words IN SHARE ROW EXCLUSIVE MODE`;
    if (Number(expires) <= Date.now()) throw stale();
    const rows = await snapshot(tx, ids);
    const expected = signature(actor, expires, rows);
    if (!timingSafeEqual(Buffer.from(signed), Buffer.from(expected)))
      throw stale();
    if (rows.some((row) => row.favoriteWords.length > 0))
      throw conflict(
        "Không thể xóa: có từ vựng đang được người học yêu thích. Vui lòng bỏ các mục này khỏi lựa chọn.",
      );
    const result = await tx.word.deleteMany({ where: { id: { in: ids } } });
    await tx.adminAuditLog.create({
      data: {
        actorId: actor,
        action: "WORD_BULK_DELETE",
        changes: rows.map((row) => ({
          id: row.id,
          text: row.text,
          readingCount: row.readings.length,
          senseCount: row.senses.length,
          glossCount: row.senses.reduce(
            (sum, sense) => sum + sense.glosses.length,
            0,
          ),
          linkCount: row.wordKanjis.length,
        })),
      },
    });
    return { deletedCount: result.count };
  });
}
