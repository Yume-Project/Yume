import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  CONTENT_IMPORT_PREVIEW_HEADER,
  CONTENT_IMPORT_RUN_HEADER,
  type ContentImportPreview,
  type ContentImportRun,
} from "@app/shared";
import type { AuthUser } from "../src/types.js";

type ImportFile = { name: string; bytes: Buffer };

function ndjson(name: string, records: object[]): ImportFile {
  return {
    name,
    bytes: Buffer.from(
      records.map((record) => JSON.stringify(record)).join("\n"),
    ),
  };
}

async function testContext() {
  const { prisma } = await import("../src/lib/prisma.js");
  const { default: router } =
    await import("../src/modules/content-import/content-import.routes.js");
  const { errorHandler } = await import("../src/middleware/error.js");
  const marker = randomUUID();
  const actor: AuthUser = { id: 42, role: "ADMIN" };
  const runs = new Set<string>();

  function app(user: AuthUser | null = actor) {
    const instance = express();
    instance.use((req, _res, next) => {
      if (user) req.user = user;
      next();
    });
    instance.use(router);
    instance.use(errorHandler);
    return instance;
  }

  async function preview(files: ImportFile[]) {
    const post = request(app()).post("/preview");
    for (const { name, bytes } of files) post.attach("files", bytes, name);
    const response = await post.expect(200);
    return response.body as ContentImportPreview;
  }

  function apply(
    files: ImportFile[],
    token: string,
    options: { id?: string; user?: AuthUser | null } = {},
  ) {
    const id = options.id ?? randomUUID();
    runs.add(id);
    const post = request(app(options.user === undefined ? actor : options.user))
      .post("/apply")
      .set(CONTENT_IMPORT_PREVIEW_HEADER, token)
      .set(CONTENT_IMPORT_RUN_HEADER, id);
    for (const { name, bytes } of files) post.attach("files", bytes, name);
    return post;
  }

  function grammar(index: number) {
    return {
      title: marker + index,
      pattern: marker + index,
      sourceId: marker + index,
      jlpt: null,
      meaning: "Nghĩa",
      examples: [],
    };
  }

  async function cleanup() {
    try {
      if (runs.size)
        await prisma.adminAuditLog.deleteMany({
          where: {
            action: "WEB_IMPORT_BATCH",
            OR: [...runs].map((runId) => ({
              changes: { path: ["0", "runId"], equals: runId },
            })),
          },
        });
      await prisma.contentImportRun.deleteMany({
        where: { id: { in: [...runs] } },
      });
      await prisma.contentImportReceipt.deleteMany({
        where: { sourceId: { startsWith: marker } },
      });
      await prisma.grammar.deleteMany({
        where: { title: { startsWith: marker } },
      });
      await prisma.flashcardDeck.deleteMany({
        where: { name: { startsWith: marker } },
      });
    } finally {
      await prisma.$disconnect();
    }
  }

  return { app, apply, actor, cleanup, grammar, marker, preview, prisma, runs };
}

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Admin content import apply on PostgreSQL",
  () => {
    it("binds apply to the admin and exact files, rechecks conflicts and persists provenance", async () => {
      const t = await testContext();
      try {
        const manifest = { license: "Fixture license", attribution: "Fixture" };
        const original = ndjson("grammar.ndjson", [t.grammar(1), t.grammar(2)]);
        const files = [
          original,
          {
            name: "manifest.json",
            bytes: Buffer.from(JSON.stringify(manifest)),
          },
        ];
        const { previewToken } = await t.preview(files);
        if (!previewToken) throw new Error("Expected a signed preview");
        await t.apply(files, previewToken, { user: null }).expect(401);
        await t
          .apply(files, previewToken, { user: { id: 8, role: "USER" } })
          .expect(403);
        await t
          .apply(files, previewToken, { user: { id: 8, role: "ADMIN" } })
          .expect(400);
        await t.apply(files, previewToken + "z").expect(400);
        await t
          .apply(
            [
              {
                ...original,
                bytes: Buffer.concat([original.bytes, Buffer.from("\n")]),
              },
              files[1],
            ],
            previewToken,
          )
          .expect(400);
        await t.apply([original], previewToken).expect(400);

        const later = Date.now() + 16 * 60_000;
        const clock = vi.spyOn(Date, "now").mockReturnValue(later);
        try {
          await t.apply(files, previewToken).expect(400);
        } finally {
          clock.mockRestore();
        }
        expect(
          await t.prisma.contentImportRun.count({
            where: { id: { in: [...t.runs] } },
          }),
        ).toBe(0);

        const postPreview = t.grammar(2);
        await t.prisma.grammar.create({
          data: {
            title: postPreview.title,
            pattern: postPreview.pattern,
            meaning: "Giữ nguyên",
          },
        });
        const [first, second] = await Promise.all([
          t.apply(files, previewToken).expect(200),
          t.apply(files, previewToken).expect(200),
        ]);
        const results = [first.body, second.body] as ContentImportRun[];
        expect(results.map(({ imported }) => imported)).toEqual(
          expect.arrayContaining([0, 1]),
        );
        expect(results.map(({ skipped }) => skipped)).toEqual(
          expect.arrayContaining([0, 1]),
        );
        expect(
          results.every(
            ({ status, conflict }) => status === "COMPLETED" && conflict === 1,
          ),
        ).toBe(true);
        expect(
          await t.prisma.grammar.count({
            where: { title: { startsWith: t.marker } },
          }),
        ).toBe(2);
        expect(
          await t.prisma.contentImportReceipt.count({
            where: { sourceId: { startsWith: t.marker } },
          }),
        ).toBe(1);

        const [run] = results;
        await request(t.app({ id: 8, role: "ADMIN" }))
          .get(`/runs/${run.id}`)
          .expect(404);
        await request(t.app()).get(`/runs/${run.id}`).expect(200, run);
        await t.apply(files, previewToken, { id: run.id }).expect(409);
        expect(
          (
            await t.prisma.contentImportRun.findUniqueOrThrow({
              where: { id: run.id },
            })
          ).provenance,
        ).toEqual(manifest);
      } finally {
        await t.cleanup();
      }
    });

    it("keeps committed chunks, rolls back a failed chunk and retries without duplicates", async () => {
      const t = await testContext();
      const { key } =
        await import("../src/modules/content-import/content-import-format.js");
      try {
        const cardSourceId = t.marker + "card";
        const deckSourceId = t.marker + "deck";
        const blocker = await t.prisma.flashcardDeck.create({
          data: {
            name: t.marker + "blocker",
            visibility: "SHARED",
            cards: {
              create: {
                front: "表",
                back: "Mặt trước",
                position: 1,
                seedKey: `content-import:${key(deckSourceId, cardSourceId)}`,
              },
            },
          },
        });
        const files = [
          ndjson(
            "grammar.ndjson",
            Array.from({ length: 26 }, (_, i) => t.grammar(i + 1)),
          ),
          ndjson("flashcards.ndjson", [
            {
              sourceId: deckSourceId,
              name: deckSourceId,
              description: null,
              cards: [
                { sourceId: cardSourceId, front: "表", back: "Mặt trước" },
              ],
            },
          ]),
        ];
        const { previewToken } = await t.preview(files);
        if (!previewToken) throw new Error("Expected a signed preview");
        const partial = await t.apply(files, previewToken).expect(200);
        expect(partial.body).toMatchObject({
          status: "PARTIAL",
          total: 27,
          imported: 25,
          skipped: 0,
          conflict: 0,
          failed: 2,
          diagnostics: [{ file: "grammar.ndjson", line: 26 }],
        });
        expect(
          await t.prisma.grammar.count({
            where: { title: { startsWith: t.marker } },
          }),
        ).toBe(25);
        expect(
          await t.prisma.contentImportReceipt.count({
            where: { sourceId: { startsWith: t.marker } },
          }),
        ).toBe(25);

        await t.prisma.flashcardDeck.delete({ where: { id: blocker.id } });
        const retried = await t.apply(files, previewToken).expect(200);
        expect(retried.body).toMatchObject({
          status: "COMPLETED",
          imported: 2,
          skipped: 25,
          failed: 0,
        });
        expect(
          await t.prisma.grammar.count({
            where: { title: { startsWith: t.marker } },
          }),
        ).toBe(26);
        expect(
          await t.prisma.contentImportReceipt.count({
            where: { sourceId: { startsWith: t.marker } },
          }),
        ).toBe(27);
      } finally {
        await t.cleanup();
      }
    });

    it("reports interrupted runs and bounds the number of web records", async () => {
      const t = await testContext();
      try {
        const id = randomUUID();
        t.runs.add(id);
        await t.prisma.contentImportRun.create({
          data: {
            id,
            actorId: t.actor.id,
            total: 50,
            imported: 25,
            uploadDigest: "fixture",
            updatedAt: new Date(Date.now() - 3 * 60_000),
          },
        });
        const interrupted = await request(t.app())
          .get(`/runs/${id}`)
          .expect(200);
        expect(interrupted.body).toMatchObject({
          status: "PARTIAL",
          imported: 25,
          total: 50,
        });
        expect(
          (await t.prisma.contentImportRun.findUniqueOrThrow({ where: { id } }))
            .status,
        ).toBe("PARTIAL");

        const big = [
          ndjson(
            "grammar.ndjson",
            Array.from({ length: 501 }, (_, i) => t.grammar(i)),
          ),
        ];
        const { previewToken } = await t.preview(big);
        if (!previewToken) throw new Error("Expected a signed preview");
        await t.apply(big, previewToken).expect(400);
        expect(
          await t.prisma.grammar.count({
            where: { title: { startsWith: t.marker } },
          }),
        ).toBe(0);
      } finally {
        await t.cleanup();
      }
    });
  },
);

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Web import batch audit",
  () => {
    it("commits audit/progress/receipts atomically and preserves partial retry counts", async () => {
      const t = await testContext();
      const failedRun = randomUUID(),
        retryRun = randomUUID();
      try {
        const files = [
          ndjson(
            "grammar.ndjson",
            Array.from({ length: 26 }, (_, i) => t.grammar(i)),
          ),
          ndjson("flashcards.ndjson", [
            {
              sourceId: t.marker + "deck",
              name: t.marker + "deck",
              description: null,
              cards: [],
            },
          ]),
        ];
        const { previewToken } = await t.preview(files);
        if (!previewToken) throw Error("preview missing");
        const audits = (runId: string) =>
          t.prisma.adminAuditLog.findMany({
            where: {
              action: "WEB_IMPORT_BATCH",
              changes: { path: ["0", "runId"], equals: runId },
            },
            orderBy: { createdAt: "asc" },
          });
        // Only this test run's second audit insertion fails, leaving batch one committed.
        await t.prisma.$executeRawUnsafe(
          `CREATE FUNCTION import_audit_test_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'WEB_IMPORT_BATCH' AND NEW.changes->0->>'runId' = '${failedRun}' AND NEW.changes->0->>'id' = '2' THEN RAISE EXCEPTION 'audit test failure'; END IF; RETURN NEW; END $$`,
        );
        await t.prisma.$executeRawUnsafe(
          `CREATE TRIGGER import_audit_test_reject BEFORE INSERT ON admin_audit_logs FOR EACH ROW EXECUTE FUNCTION import_audit_test_reject()`,
        );
        const partial = await t
          .apply(files, previewToken, { id: failedRun })
          .expect(200);
        expect(partial.body).toMatchObject({
          status: "PARTIAL",
          imported: 25,
          skipped: 0,
          failed: 2,
        });
        const first = await audits(failedRun);
        expect(first).toHaveLength(1);
        expect(first[0].actorId).toBe(t.actor.id);
        expect(first[0].changes).toEqual([
          {
            id: 1,
            runId: failedRun,
            contentTypes: ["grammar"],
            recordCount: 25,
            imported: 25,
            skipped: 0,
            conflict: 0,
          },
        ]);
        expect(
          await t.prisma.contentImportReceipt.count({
            where: { sourceId: { startsWith: t.marker } },
          }),
        ).toBe(25);
        expect(
          await t.prisma.grammar.count({
            where: { title: { startsWith: t.marker } },
          }),
        ).toBe(25);
        expect(
          await t.prisma.flashcardDeck.count({
            where: { name: t.marker + "deck" },
          }),
        ).toBe(0);
        await t.prisma.$executeRawUnsafe(
          `DROP TRIGGER import_audit_test_reject ON admin_audit_logs`,
        );
        await t.prisma.$executeRawUnsafe(
          `DROP FUNCTION import_audit_test_reject()`,
        );
        const retried = await t
          .apply(files, previewToken, { id: retryRun })
          .expect(200);
        expect(retried.body).toMatchObject({
          status: "COMPLETED",
          imported: 2,
          skipped: 25,
          conflict: 0,
        });
        const history = await audits(retryRun);
        expect(history).toHaveLength(2);
        expect(history[0].changes).toEqual([
          {
            id: 1,
            runId: retryRun,
            contentTypes: ["grammar"],
            recordCount: 25,
            imported: 0,
            skipped: 25,
            conflict: 0,
          },
        ]);
        expect(history[1].changes).toEqual([
          {
            id: 2,
            runId: retryRun,
            contentTypes: ["grammar", "flashcards"],
            recordCount: 2,
            imported: 2,
            skipped: 0,
            conflict: 0,
          },
        ]);
        await t.apply(files, previewToken, { id: retryRun }).expect(409);
        expect(await audits(retryRun)).toHaveLength(2);
        // A conflict-only batch is committed progress and is audited without catalog insertion.
        const conflicting = [
          ndjson("grammar.ndjson", [
            { ...t.grammar(0), meaning: "Changed source" },
          ]),
        ];
        const checked = await t.preview(conflicting);
        if (!checked.previewToken) throw Error("preview missing");
        const conflictRun = randomUUID();
        const conflicted = await t
          .apply(conflicting, checked.previewToken, { id: conflictRun })
          .expect(200);
        expect(conflicted.body.conflict).toBe(1);
        expect((await audits(conflictRun))[0].changes).toEqual([
          {
            id: 1,
            runId: conflictRun,
            contentTypes: ["grammar"],
            recordCount: 1,
            imported: 0,
            skipped: 0,
            conflict: 1,
          },
        ]);
      } finally {
        await t.prisma.$executeRawUnsafe(
          `DROP TRIGGER IF EXISTS import_audit_test_reject ON admin_audit_logs`,
        );
        await t.prisma.$executeRawUnsafe(
          `DROP FUNCTION IF EXISTS import_audit_test_reject()`,
        );
        await t.cleanup();
      }
    });
  },
);
