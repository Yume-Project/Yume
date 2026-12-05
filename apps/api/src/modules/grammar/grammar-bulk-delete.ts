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
  const rows = await tx.grammar.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    include: { examples: { orderBy: { id: "asc" } } },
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
export async function previewGrammarDeletion(actor: number, ids: number[]) {
  return prisma.$transaction(
    async (tx) => {
      const rows = await snapshot(tx, ids);
      const expires = String(Date.now() + 15 * 60 * 1000);
      const items = rows.map((row) => ({
        id: row.id,
        title: row.title,
        pattern: row.pattern,
        exampleCount: row.examples.length,
      }));
      return {
        token: `${expires}.${signature(actor, expires, rows)}`,
        items,
        exampleCount: items.reduce((sum, item) => sum + item.exampleCount, 0),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export async function applyGrammarDeletion(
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
    // Block concurrent grammar/example writes until the reviewed snapshot is deleted.
    await tx.$executeRaw`LOCK TABLE grammars, grammar_examples IN SHARE ROW EXCLUSIVE MODE`;
    if (Number(expires) <= Date.now()) throw stale();
    const rows = await snapshot(tx, ids);
    const expected = signature(actor, expires, rows);
    if (!timingSafeEqual(Buffer.from(signed), Buffer.from(expected)))
      throw stale();
    const result = await tx.grammar.deleteMany({ where: { id: { in: ids } } });
    await tx.adminAuditLog.create({
      data: {
        actorId: actor,
        action: "GRAMMAR_BULK_DELETE",
        changes: rows.map((row) => ({
          id: row.id,
          title: row.title,
          pattern: row.pattern,
          exampleCount: row.examples.length,
        })),
      },
    });
    return { deletedCount: result.count };
  });
}
