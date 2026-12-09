import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.AUTH_RACE_DB_TEST !== "1")(
  "verification cooldown on PostgreSQL",
  () => {
    it("issues one token for concurrent requests, expires the cooldown, and never issues after verification", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { reserveVerificationToken } =
        await import("../src/lib/verification-tokens.js");
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          displayName: "Cooldown",
          passwordHash: "fixture",
        },
      });
      const future = new Date(Date.now() + 30 * 60_000);
      try {
        const outcomes = await Promise.all([
          reserveVerificationToken(user.id, randomUUID(), future),
          reserveVerificationToken(user.id, randomUUID(), future),
        ]);
        expect(outcomes.filter(Boolean)).toHaveLength(1);
        expect(
          await prisma.verificationToken.count({ where: { userId: user.id } }),
        ).toBe(1);
        await prisma.verificationToken.updateMany({
          where: { userId: user.id },
          data: { createdAt: new Date(Date.now() - 61_000) },
        });
        expect(
          await reserveVerificationToken(user.id, randomUUID(), future),
        ).toBe(true);
        await prisma.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: new Date() },
        });
        expect(
          await reserveVerificationToken(user.id, randomUUID(), future),
        ).toBe(false);
        expect(
          await prisma.verificationToken.count({ where: { userId: user.id } }),
        ).toBe(2);
      } finally {
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
      }
    });
  },
);
