import { prisma } from "../../lib/prisma.js";
import { hashPassword, verifyPassword } from "../../lib/passwords.js";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

import { badRequest, unauthorized } from "../../errors.js";
import type { UpdateProfileInput } from "@app/shared";
import { revokeAccountSessions } from "../../lib/session-store.js";

const profileSelect = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  status: true,
  createdAt: true,
  avatarKey: true,
} as const;

export async function getProfile(userId: number) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: profileSelect,
  });
}

export async function updateProfile(userId: number, data: UpdateProfileInput) {
  return prisma.user.update({
    where: { id: userId },
    data: { displayName: data.displayName },
    select: profileSelect,
  });
}

export async function changePassword(
  userId: number,
  oldPass: string,
  newPass: string,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw unauthorized("Không tìm thấy người dùng");
  }

  const isValid = await verifyPassword(oldPass, user.passwordHash);
  if (!isValid) {
    throw unauthorized("Mật khẩu cũ không chính xác");
  }

  const newHash = await hashPassword(newPass);

  // Commit removal of legacy PostgreSQL sessions before the Redis revocation.
  // If the password transaction fails after revoking Redis sessions, rolling
  // back to the older app must not restore sessions it can authenticate.
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: userId } });
    if (!current || current.passwordHash !== user.passwordHash) {
      throw unauthorized("Mật khẩu cũ không chính xác");
    }
    await tx.session.deleteMany({ where: { userId } });
  });

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: userId } });
    if (!current || current.passwordHash !== user.passwordHash) {
      throw unauthorized("Mật khẩu cũ không chính xác");
    }
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });
    await tx.session.deleteMany({ where: { userId } });
    await tx.notification.create({
      data: {
        userId,
        type: "PASSWORD_CHANGED",
        payload: { message: "Mật khẩu của bạn đã được thay đổi thành công." },
      },
    });
    await revokeAccountSessions(userId);
  });
}

export async function updateAvatar(userId: number, bytes: Buffer) {
  let image: Buffer;
  try {
    const decoder = sharp(bytes, {
      limitInputPixels: 16_000_000,
      failOn: "error",
    });
    const metadata = await decoder.metadata();
    if (
      !metadata.format ||
      !["jpeg", "png", "webp"].includes(metadata.format)
    ) {
      throw new Error("Unsupported image");
    }
    image = await decoder.rotate().webp().toBuffer();
  } catch {
    throw badRequest("File ảnh không hợp lệ (jpeg, png, webp)");
  }

  const directory = path.join(process.cwd(), "uploads");
  const filename = `${userId}-${randomUUID()}.webp`;
  const destination = path.join(directory, filename);
  await fs.mkdir(directory, { recursive: true });
  let previous: string | null = null;
  let user;
  try {
    await fs.writeFile(destination, image, { flag: "wx" });
    user = await prisma.$transaction(async (tx) => {
      // Serialize replacements so each successful upload cleans up its predecessor.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const existing = await tx.user.findUniqueOrThrow({
        where: { id: userId },
      });
      previous = existing.avatarKey;
      return tx.user.update({
        where: { id: userId },
        data: { avatarKey: filename },
        select: { id: true, avatarKey: true },
      });
    });
  } catch (error) {
    await fs.unlink(destination).catch(() => {});
    throw error;
  }
  if (previous) {
    await fs
      .unlink(path.join(directory, path.basename(previous)))
      .catch(() => {});
  }
  return user;
}
