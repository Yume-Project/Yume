import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.AUTH_RACE_DB_TEST !== "1")(
  "administrator availability on PostgreSQL",
  () => {
    it("prevents self-lock and concurrent mutual lockout, preserving the surviving administrator session", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { updateUserStatus } =
        await import("../src/modules/users/users.service.js");
      const marker = randomUUID();
      const users = await Promise.all(
        [1, 2].map((n) =>
          prisma.user.create({
            data: {
              email: `${marker}-${n}@example.test`,
              displayName: "Admin",
              passwordHash: "fixture",
              role: "ADMIN",
              sessions: {
                create: {
                  tokenHash: randomUUID(),
                  expiresAt: new Date(Date.now() + 60_000),
                },
              },
            },
          }),
        ),
      );
      try {
        await expect(
          updateUserStatus(users[0].id, "LOCKED", users[0].id),
        ).rejects.toMatchObject({ status: 409 });
        expect(
          await prisma.session.count({ where: { userId: users[0].id } }),
        ).toBe(1);
        const outcomes = await Promise.allSettled([
          updateUserStatus(users[0].id, "LOCKED", users[1].id),
          updateUserStatus(users[1].id, "LOCKED", users[0].id),
        ]);
        expect(
          outcomes.filter((result) => result.status === "fulfilled"),
        ).toHaveLength(1);
        const records = await prisma.user.findMany({
          where: { id: { in: users.map((u) => u.id) } },
        });
        const active = records.find((u) => u.status === "ACTIVE")!;
        const locked = records.find((u) => u.status === "LOCKED")!;
        expect(active).toBeDefined();
        expect(locked).toBeDefined();
        expect(
          await prisma.session.count({ where: { userId: active.id } }),
        ).toBe(1);
        expect(
          await prisma.session.count({ where: { userId: locked.id } }),
        ).toBe(0);
        await expect(
          updateUserStatus(locked.id, "ACTIVE", active.id),
        ).resolves.toMatchObject({ status: "ACTIVE" });
        await expect(
          updateUserStatus(2147483647, "ACTIVE", active.id),
        ).resolves.toBeNull();
      } finally {
        await prisma.user.deleteMany({
          where: { id: { in: users.map((u) => u.id) } },
        });
        await prisma.$disconnect();
      }
    });
  },
);
