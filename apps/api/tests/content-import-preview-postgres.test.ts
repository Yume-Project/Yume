import { createHash, randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { ContentImportPreview } from "@app/shared";

describe.skipIf(process.env.GRAMMAR_BULK_DB_TEST !== "1")(
  "Admin content import preview on PostgreSQL",
  () => {
    it("reports all five content types, receipts, and conflicts without writing learning data", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { default: router } =
        await import("../src/modules/content-import/content-import.routes.js");
      const { errorHandler } = await import("../src/middleware/error.js");
      const { recordDigest } =
        await import("../src/modules/content-import/content-import-format.js");
      const marker = randomUUID();
      const email = `${marker}@example.test`;
      const app = express();
      app.use((req, _res, next) => {
        req.user = { id: 42, role: "ADMIN" };
        next();
      });
      app.use(router);
      app.use(errorHandler);

      const kanji = "龘";
      const grammar = {
        sourceId: marker + "new",
        title: marker,
        pattern: marker + "pattern",
        meaning: "Nghĩa",
        jlpt: null,
        examples: [],
      };
      const unchanged = {
        ...grammar,
        sourceId: marker + "unchanged",
        pattern: marker + "seen",
      };
      const changed = {
        ...grammar,
        sourceId: marker + "changed",
        pattern: marker + "changed",
      };
      const conflict = {
        ...grammar,
        sourceId: marker + "conflict",
        pattern: marker + "existing",
      };
      try {
        const user = await prisma.user.create({
          data: {
            email,
            passwordHash: "fixture",
            displayName: "Preview fixture",
          },
        });
        await prisma.flashcardDeck.create({
          data: { name: marker, userId: user.id, visibility: "PERSONAL" },
        });
        await prisma.grammar.create({
          data: {
            title: marker,
            pattern: conflict.pattern,
            meaning: "Giữ nguyên",
          },
        });
        await prisma.contentImportReceipt.createMany({
          data: [
            {
              kind: "grammar",
              sourceId: unchanged.sourceId,
              digest: recordDigest(unchanged),
            },
            {
              kind: "grammar",
              sourceId: changed.sourceId,
              digest: "different",
            },
          ],
        });

        const manifest = JSON.stringify({
          attribution: "Fixture",
          license: "Test license",
          sources: ["Source"],
        });
        function preview(ending = "") {
          return request(app)
            .post("/preview")
            .attach(
              "files",
              Buffer.from(
                [grammar, unchanged, changed, conflict]
                  .map((record) => JSON.stringify(record))
                  .join("\n") + ending,
              ),
              "grammar.ndjson",
            )
            .attach(
              "files",
              Buffer.from(
                JSON.stringify({
                  sourceId: marker,
                  character: kanji,
                  strokeCount: null,
                  radical: null,
                  jlpt: null,
                  grade: null,
                }),
              ),
              "kanji.ndjson",
            )
            .attach(
              "files",
              Buffer.from(
                JSON.stringify({
                  sourceId: marker,
                  text: marker,
                  jlpt: null,
                  readings: [{ kana: "かな", isPrimary: true }],
                  senses: [{ partOfSpeech: [], glosses: ["Nghĩa"] }],
                }),
              ),
              "vocabulary.ndjson",
            )
            .attach(
              "files",
              Buffer.from(
                JSON.stringify({
                  sourceId: marker,
                  title: marker,
                  content: "例",
                  translation: null,
                  jlpt: null,
                  questions: [],
                }),
              ),
              "reading.ndjson",
            )
            .attach(
              "files",
              Buffer.from(
                JSON.stringify({
                  sourceId: marker,
                  name: marker,
                  description: null,
                  cards: [],
                }),
              ),
              "flashcards.ndjson",
            )
            .attach("files", Buffer.from(manifest), "manifest.json");
        }
        const beforeKanji = await prisma.kanji.count({
          where: { character: kanji },
        });
        const response = await preview()
          .expect(200)
          .expect("Cache-Control", "no-store");
        const body = response.body as ContentImportPreview;
        expect(body.counts).toEqual({
          total: 8,
          valid: 8,
          invalid: 0,
          new: 5 - beforeKanji,
          unchanged: 1,
          duplicate: 0,
          conflict: 2 + beforeKanji,
        });
        expect(body.provenance).toEqual(JSON.parse(manifest));
        expect(
          body.diagnostics
            .filter(({ file }) => file === "grammar.ndjson")
            .map(({ line }) => line),
        ).toEqual([3, 4]);
        const token = body.previewToken!;
        const [payload, signature] = token.split(".");
        expect(signature).toMatch(/^[A-Za-z0-9_-]{43}$/);
        const binding = JSON.parse(
          Buffer.from(payload, "base64url").toString(),
        );
        expect(binding).toMatchObject({
          version: 1,
          actorId: 42,
          files: expect.arrayContaining([
            [
              "manifest.json",
              createHash("sha256").update(manifest).digest("hex"),
            ],
          ]),
        });
        const altered = (await preview("\n").expect(200))
          .body as ContentImportPreview;
        const alteredBinding = JSON.parse(
          Buffer.from(
            altered.previewToken!.split(".")[0],
            "base64url",
          ).toString(),
        );
        expect(altered.counts).toEqual(body.counts);
        expect(alteredBinding.files).not.toEqual(binding.files);

        expect(await prisma.kanji.count({ where: { character: kanji } })).toBe(
          beforeKanji,
        );
        expect(await prisma.grammar.count({ where: { title: marker } })).toBe(
          1,
        );
        expect(await prisma.word.count({ where: { text: marker } })).toBe(0);
        expect(
          await prisma.readingPassage.count({ where: { title: marker } }),
        ).toBe(0);
        expect(
          await prisma.flashcardDeck.count({
            where: { name: marker, visibility: "SHARED" },
          }),
        ).toBe(0);
        expect(
          await prisma.contentImportReceipt.count({
            where: { sourceId: { startsWith: marker } },
          }),
        ).toBe(2);
      } finally {
        try {
          await prisma.grammar.deleteMany({ where: { title: marker } });
          await prisma.contentImportReceipt.deleteMany({
            where: { sourceId: { startsWith: marker } },
          });
          await prisma.user.deleteMany({ where: { email } });
        } finally {
          await prisma.$disconnect();
        }
      }
    });
  },
);
