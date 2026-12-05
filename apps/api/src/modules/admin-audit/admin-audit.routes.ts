import { Router } from "express";
import { adminAuditQuerySchema } from "@app/shared";
import { requireRole } from "../../middleware/auth.js";
import { badRequest } from "../../errors.js";
import { prisma } from "../../lib/prisma.js";
import type { Prisma } from "../../../generated/prisma/client.js";
const router = Router();
router.get("/", requireRole("ADMIN"), async (req, res) => {
  const parsed = adminAuditQuerySchema.safeParse(req.query);
  if (!parsed.success) throw badRequest("Bộ lọc lịch sử không hợp lệ.");
  const { action, actorId, from, to, page } = parsed.data;
  const end = to ? new Date(`${to}T00:00:00Z`) : undefined;
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  const where = {
    ...(action ? { action } : {}),
    ...(actorId ? { actorId } : {}),
    ...(from || end
      ? {
          createdAt: {
            ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}),
            ...(end ? { lt: end } : {}),
          },
        }
      : {}),
  } satisfies Prisma.AdminAuditLogWhereInput;
  const result = await prisma.$transaction(
    async (tx) => ({
      items: await tx.adminAuditLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 20,
        skip: (page - 1) * 20,
      }),
      total: await tx.adminAuditLog.count({ where }),
    }),
    { isolationLevel: "RepeatableRead" },
  );
  res.json({ ...result, page, pageSize: 20 });
});
export default router;
