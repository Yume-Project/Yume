import { prisma } from "./prisma.js";
import { issueSession } from "./session-store.js";

// bcrypt runs before this transaction; recheck the exact credential under the
// same user-row lock taken by password changes before issuing a session.
export async function createLoginSession(
  userId: number,
  expectedPasswordHash: string,
  tokenHash: string,
  expiresAt: Date,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const current = await tx.user.findUnique({ where: { id: userId } });
    if (
      !current ||
      current.passwordHash !== expectedPasswordHash ||
      current.status !== "ACTIVE" ||
      !current.emailVerifiedAt
    )
      return false;
    await issueSession(userId, tokenHash, expiresAt);
    return true;
  });
}
