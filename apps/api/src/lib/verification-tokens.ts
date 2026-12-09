import { prisma } from "./prisma.js";

export function reserveVerificationToken(
  userId: number,
  tokenHash: string,
  expiresAt: Date,
) {
  return prisma.$transaction(async (tx) => {
    const users = await tx.$queryRaw<
      { id: number }[]
    >`SELECT id FROM users WHERE id = ${userId} AND "emailVerifiedAt" IS NULL FOR UPDATE`;
    if (!users.length) return false;
    const now = new Date();
    await tx.verificationToken.deleteMany({
      where: {
        userId,
        OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }],
      },
    });
    const recent = await tx.verificationToken.findFirst({
      where: {
        userId,
        type: "EMAIL_VERIFY",
        createdAt: { gt: new Date(now.getTime() - 60_000) },
      },
      select: { id: true },
    });
    if (recent) return false;
    await tx.verificationToken.create({
      data: { tokenHash, type: "EMAIL_VERIFY", userId, expiresAt },
    });
    return true;
  });
}
