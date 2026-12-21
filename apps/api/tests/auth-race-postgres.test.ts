import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { verifyPassword } from "../src/lib/passwords.js";
import { describe, expect, it } from "vitest";

const tokenHash = () =>
  createHash("sha256").update(randomBytes(32)).digest("hex");

// These tests use a disposable database, just like the other PostgreSQL suites.
describe.skipIf(process.env.AUTH_RACE_DB_TEST !== "1")(
  "session/password coordination on PostgreSQL",
  () => {
    it("rejects an in-flight login whose checked password was changed while it waited for the user lock", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createLoginSession } =
        await import("../src/lib/login-session.js");
      const { redis } = await import("../src/lib/redis.js");
      const { sessionStoreKeys } = await import("../src/lib/session-store.js");
      if (redis.status !== "ready")
        await new Promise<void>((resolve) => redis.once("ready", resolve));
      const oldHash = await hash("OldPassword1", 4);
      const newHash = await hash("NewPassword1", 4);
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          displayName: "Race",
          passwordHash: oldHash,
          emailVerifiedAt: new Date(),
        },
      });
      let release!: () => void;
      let locked!: () => void;
      const ready = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const nextTokenHash = tokenHash();
      const changing = prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
        locked();
        await gate;
        await tx.user.update({
          where: { id: user.id },
          data: { passwordHash: newHash },
        });
        await tx.session.deleteMany({ where: { userId: user.id } });
      });
      try {
        await ready;
        const login = createLoginSession(
          user.id,
          oldHash,
          randomUUID(),
          new Date(Date.now() + 60_000),
        );
        // Both operations are started while the password transaction owns the row.
        release();
        await changing;
        await expect(login).resolves.toBe(false);
        expect(await prisma.session.count({ where: { userId: user.id } })).toBe(
          0,
        );
        await expect(
          createLoginSession(
            user.id,
            newHash,
            nextTokenHash,
            new Date(Date.now() + 60_000),
          ),
        ).resolves.toBe(true);
      } finally {
        release();
        await changing.catch(() => {});
        await redis.del(
          sessionStoreKeys.sessionKey(nextTokenHash),
          sessionStoreKeys.generationKey(user.id),
        );
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
      }
    });

    it("revokes a login committed before a password change and rejects the previous password", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { createLoginSession } =
        await import("../src/lib/login-session.js");
      const { changePassword } =
        await import("../src/modules/profile/profile.service.js");
      const { redis } = await import("../src/lib/redis.js");
      const { sessionStoreKeys, resolveSessionUserId } =
        await import("../src/lib/session-store.js");
      if (redis.status !== "ready")
        await new Promise<void>((resolve) => redis.once("ready", resolve));
      const passwordHash = await hash("OldPassword1", 4);
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          displayName: "Race",
          passwordHash,
          emailVerifiedAt: new Date(),
        },
      });
      const issuedTokenHash = tokenHash();
      try {
        await expect(
          createLoginSession(
            user.id,
            passwordHash,
            issuedTokenHash,
            new Date(Date.now() + 60_000),
          ),
        ).resolves.toBe(true);
        expect(await resolveSessionUserId(issuedTokenHash)).toBe(user.id);
        await changePassword(user.id, "OldPassword1", "NewPassword1");
        expect(await resolveSessionUserId(issuedTokenHash)).toBeNull();
        expect(await prisma.session.count({ where: { userId: user.id } })).toBe(
          0,
        );
        expect(
          await verifyPassword(
            "NewPassword1",
            (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
              .passwordHash,
          ),
        ).toBe(true);
        await expect(
          changePassword(user.id, "OldPassword1", "OtherPassword1"),
        ).rejects.toMatchObject({ status: 401 });
        expect(
          await prisma.notification.count({
            where: { userId: user.id, type: "PASSWORD_CHANGED" },
          }),
        ).toBe(1);
      } finally {
        await redis.del(
          sessionStoreKeys.sessionKey(issuedTokenHash),
          sessionStoreKeys.generationKey(user.id),
        );
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
      }
    });
    it("does not restore legacy PostgreSQL sessions when commit fails after Redis revocation", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { changePassword } =
        await import("../src/modules/profile/profile.service.js");
      const { redis } = await import("../src/lib/redis.js");
      const { issueSession, resolveSessionUserId, sessionStoreKeys } =
        await import("../src/lib/session-store.js");
      if (redis.status !== "ready")
        await new Promise<void>((resolve) => redis.once("ready", resolve));
      const passwordHash = await hash("OldPassword1", 4);
      const user = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.test`,
          displayName: "Rollback",
          passwordHash,
          emailVerifiedAt: new Date(),
        },
      });
      const name = `auth_failure_${randomUUID().replaceAll("-", "")}`;
      const issuedTokenHash = tokenHash();
      try {
        await prisma.session.create({
          data: {
            userId: user.id,
            tokenHash: randomUUID(),
            expiresAt: new Date(Date.now() + 60_000),
          },
        });
        await issueSession(
          user.id,
          issuedTokenHash,
          new Date(Date.now() + 60_000),
        );
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION "${name}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."userId" = ${user.id} THEN RAISE EXCEPTION 'forced notification failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE CONSTRAINT TRIGGER "${name}" AFTER INSERT ON notifications DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "${name}"()`,
        );
        await expect(
          changePassword(user.id, "OldPassword1", "NewPassword1"),
        ).rejects.toThrow();
        expect(
          (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
            .passwordHash,
        ).toBe(passwordHash);
        expect(await prisma.session.count({ where: { userId: user.id } })).toBe(
          0,
        );
        expect(await resolveSessionUserId(issuedTokenHash)).toBeNull();
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS "${name}" ON notifications`,
        );
        await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"()`);
        await redis.del(
          sessionStoreKeys.sessionKey(issuedTokenHash),
          sessionStoreKeys.generationKey(user.id),
        );
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.$disconnect();
      }
    });
  },
);
