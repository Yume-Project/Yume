import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
describe.skipIf(process.env.SHARED_DECK_AUDIT_DB_TEST !== "1")(
  "Shared deck audit on PostgreSQL",
  () => {
    it("audits deletions atomically, rejects stale/ineligible selections, and preserves personal decks", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const {
        previewSharedDeckDeletion: preview,
        applySharedDeckDeletion: apply,
      } = await import("../src/modules/flashcards/shared-deck-bulk-delete.js");
      const { default: router } =
        await import("../src/modules/admin-audit/admin-audit.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const actorId = 19198,
        marker = randomUUID();
      const user = await prisma.user.create({
        data: {
          email: `${marker}@example.test`,
          passwordHash: "test",
          displayName: "Test",
        },
      });
      const deck = await prisma.flashcardDeck.create({
        data: {
          name: marker,
          visibility: "SHARED",
          cards: { create: { front: "前", back: "Sau", position: 0 } },
        },
      });
      const personal = await prisma.flashcardDeck.create({
        data: {
          name: marker,
          userId: user.id,
          cards: { create: { front: "前", back: "Sau", position: 0 } },
        },
      });
      const app = express();
      app.use((req, _res, next) => {
        req.user = { id: actorId, role: "ADMIN" };
        next();
      });
      app.use(router);
      app.use(errorHandler);
      try {
        await expect(
          preview(actorId, [deck.id, personal.id]),
        ).rejects.toThrow();
        const stale = await preview(actorId, [deck.id]);
        await prisma.flashcard.updateMany({
          where: { deckId: deck.id },
          data: { back: "Changed" },
        });
        await expect(apply(actorId, [deck.id], stale.token)).rejects.toThrow();
        const owned = await preview(actorId, [deck.id]);
        await prisma.flashcardDeck.update({
          where: { id: deck.id },
          data: { visibility: "PERSONAL", userId: user.id },
        });
        await expect(apply(actorId, [deck.id], owned.token)).rejects.toThrow();
        await prisma.flashcardDeck.update({
          where: { id: deck.id },
          data: { visibility: "SHARED", userId: null },
        });
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          0,
        );
        await prisma.$executeRawUnsafe(
          `CREATE FUNCTION deck_audit_test_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."actorId" = 19198 THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await prisma.$executeRawUnsafe(
          `CREATE TRIGGER deck_audit_test_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION deck_audit_test_reject()`,
        );
        const review = await preview(actorId, [deck.id]);
        await expect(apply(actorId, [deck.id], review.token)).rejects.toThrow();
        expect(
          await prisma.flashcardDeck.count({ where: { id: deck.id } }),
        ).toBe(1);
        expect(
          await prisma.flashcard.count({ where: { deckId: deck.id } }),
        ).toBe(1);
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          0,
        );
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER deck_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION deck_audit_test_reject()`,
        );
        await apply(actorId, [deck.id], review.token);
        const history = await request(app)
          .get("/")
          .query({ actorId, action: "SHARED_DECK_BULK_DELETE" })
          .expect(200);
        expect(history.body.total).toBe(1);
        expect(history.body.items[0].changes).toEqual([
          { id: deck.id, name: marker, cardCount: 1 },
        ]);
        expect(
          await prisma.flashcard.count({ where: { deckId: deck.id } }),
        ).toBe(0);
        expect(
          await prisma.flashcardDeck.count({ where: { id: personal.id } }),
        ).toBe(1);
        expect(
          await prisma.flashcard.count({ where: { deckId: personal.id } }),
        ).toBe(1);
        await expect(apply(actorId, [deck.id], review.token)).rejects.toThrow();
        expect(await prisma.adminAuditLog.count({ where: { actorId } })).toBe(
          1,
        );
      } finally {
        await prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS deck_audit_test_reject ON admin_audit_logs`,
        );
        await prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS deck_audit_test_reject()`,
        );
        await prisma.flashcardDeck.deleteMany({
          where: { id: { in: [deck.id, personal.id] } },
        });
        await prisma.user.delete({ where: { id: user.id } });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    });
  },
);
