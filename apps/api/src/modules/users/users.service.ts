import type { UserListQuery } from "@app/shared";
import { conflict, forbidden } from "../../errors.js";
import { prisma } from "../../lib/prisma.js";
import { revokeAccountSessions } from "../../lib/session-store.js";

// Never select passwordHash: these fields are sent to the admin UI.
const userListSelect = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  createdAt: true,
} as const;

export async function listUsers({ page, pageSize, q }: UserListQuery) {
  const where = q
    ? {
        OR: [
          { email: { contains: q, mode: "insensitive" as const } },
          { displayName: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      select: userListSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);

  return { users, total, page, pageSize };
}

export async function getUserById(id: number) {
  return prisma.user.findUnique({
    where: { id },
    select: { ...userListSelect, updatedAt: true },
  });
}
export async function updateUserStatus(
  id: number,
  status: "ACTIVE" | "LOCKED",
  actorId: number,
) {
  if (id === actorId && status === "LOCKED")
    throw conflict("Bạn không thể tự khóa tài khoản quản trị.");
  const updated = await prisma.$transaction(async (tx) => {
    // Coordinate status decisions across requests, including two admins trying
    // to lock one another using sessions loaded before either request commits.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(89751106)`;
    await tx.$queryRaw`SELECT id FROM users WHERE id IN (${id}, ${actorId}) ORDER BY id FOR UPDATE`;
    const actor = await tx.user.findUnique({
      where: { id: actorId },
      select: { role: true, status: true },
    });
    if (!actor || actor.role !== "ADMIN" || actor.status !== "ACTIVE")
      throw forbidden("Phiên quản trị không còn hợp lệ.");
    const target = await tx.user.findUnique({
      where: { id },
      select: { role: true, status: true },
    });
    if (!target) return null;
    if (
      status === "LOCKED" &&
      target.role === "ADMIN" &&
      target.status === "ACTIVE"
    ) {
      const activeAdmins = await tx.user.count({
        where: { role: "ADMIN", status: "ACTIVE" },
      });
      if (activeAdmins <= 1)
        throw conflict("Phải giữ ít nhất một quản trị viên đang hoạt động.");
    }
    const result = await tx.user.updateMany({
      where: { id },
      data: { status },
    });

    if (result.count === 0) {
      return null;
    }

    // Khi khóa tài khoản, vô hiệu hóa các phiên đăng nhập hiện có.
    if (status === "LOCKED") {
      await tx.session.deleteMany({
        where: { userId: id },
      });
    }

    const changedUser = await tx.user.findUnique({
      where: { id },
      select: { ...userListSelect, updatedAt: true },
    });
    return changedUser;
  });
  if (status === "LOCKED" && updated) await revokeAccountSessions(id);
  return updated;
}
export async function deleteUser(id: number) {
  const deleted = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id },
      select: { id: true, role: true },
    });

    if (!user) {
      return null;
    }

    if (user.role === "ADMIN") {
      return false;
    }

    await tx.user.delete({
      where: { id },
    });
    return true;
  });
  if (deleted) await revokeAccountSessions(id);
  return deleted;
}
