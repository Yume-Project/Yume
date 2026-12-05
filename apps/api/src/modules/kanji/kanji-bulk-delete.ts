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
  const rows = await tx.kanji.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    include: {
      wordKanjis: { orderBy: [{ wordId: "asc" }, { position: "asc" }] },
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
export async function previewKanjiDeletion(actor: number, ids: number[]) {
  return prisma.$transaction(
    async (tx) => {
      const rows = await snapshot(tx, ids);
      const expires = String(Date.now() + 15 * 60 * 1000);
      const items = rows.map((row) => ({
        id: row.id,
        character: row.character,
        linkCount: row.wordKanjis.length,
      }));
      return {
        token: `${expires}.${signature(actor, expires, rows)}`,
        items,
        linkCount: items.reduce((sum, item) => sum + item.linkCount, 0),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export async function applyKanjiDeletion(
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
    // Block concurrent Kanji/link writes until the reviewed snapshot is deleted.
    await tx.$executeRaw`LOCK TABLE kanji, word_kanji IN SHARE ROW EXCLUSIVE MODE`;
    if (Number(expires) <= Date.now()) throw stale();
    const rows = await snapshot(tx, ids);
    const expected = signature(actor, expires, rows);
    if (!timingSafeEqual(Buffer.from(signed), Buffer.from(expected)))
      throw stale();
    const result = await tx.kanji.deleteMany({ where: { id: { in: ids } } });
    await tx.adminAuditLog.create({
      data: {
        actorId: actor,
        action: "KANJI_BULK_DELETE",
        changes: rows.map((row) => ({
          id: row.id,
          character: row.character,
          linkCount: row.wordKanjis.length,
        })),
      },
    });
    return { deletedCount: result.count };
  });
}
