import { randomInt, randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

describe.skipIf(process.env.BOUNDED_READ_DB_TEST !== "1")(
  "bounded learner reads on PostgreSQL",
  () => {
    const marker = `bounded-${randomUUID()}`;
    let prisma: typeof import("../src/lib/prisma.js").prisma;
    let app: express.Express;
    let owner: number;
    let other: number;
    let deckId: number;
    let kanjiId: number;
    const wordIds: number[] = [];
    let readingIds: number[] = [];

    beforeAll(async () => {
      ({ prisma } = await import("../src/lib/prisma.js"));
      const [
        { default: reading },
        { default: flashcards },
        { default: kanji },
        { errorHandler },
      ] = await Promise.all([
        import("../src/modules/reading/reading.routes.js"),
        import("../src/modules/flashcards/flashcards.routes.js"),
        import("../src/modules/kanji/kanji.routes.js"),
        import("../src/middleware/error.js"),
      ]);
      owner = (
        await prisma.user.create({
          data: {
            email: `${marker}@example.test`,
            displayName: marker,
            passwordHash: "unused",
          },
        })
      ).id;
      other = (
        await prisma.user.create({
          data: {
            email: `${marker}-other@example.test`,
            displayName: marker,
            passwordHash: "unused",
          },
        })
      ).id;
      app = express();
      app.use((req, _res, next) => {
        const viewer = req.header("x-test-viewer");
        if (viewer)
          req.user = {
            id: viewer === "owner" ? owner : other,
            role: viewer === "admin" ? "ADMIN" : "USER",
          };
        next();
      });
      app.use("/reading", reading);
      app.use("/decks", flashcards);
      app.use("/kanji", kanji);
      app.use(errorHandler);
      await prisma.readingPassage.createMany({
        data: Array.from({ length: 45 }, (_, i) => ({
          title: `${marker}-${String(i).padStart(2, "0")}`,
          content: "𠮷".repeat(161),
          jlpt: i === 44 ? 4 : 5,
        })),
      });
      readingIds = (
        await prisma.readingPassage.findMany({
          where: { title: { startsWith: marker } },
          select: { id: true },
        })
      ).map((row) => row.id);
      await prisma.flashcardDeck.createMany({
        data: Array.from({ length: 21 }, (_, i) => ({
          name: `${marker}-${i}`,
          visibility: "SHARED" as const,
        })),
      });
      deckId = (
        await prisma.flashcardDeck.create({
          data: {
            name: `${marker}-personal`,
            visibility: "PERSONAL",
            userId: owner,
            cards: {
              create: Array.from({ length: 51 }, (_, i) => ({
                front: `front-${i + 1}`,
                back: `back-${i + 1}`,
                position: i + 1,
              })),
            },
          },
        })
      ).id;
      await prisma.flashcardDeck.create({
        data: {
          name: `${marker}-private`,
          visibility: "PERSONAL",
          userId: other,
        },
      });
      await prisma.flashcardDeck.create({
        data: { name: `${marker}-%_`, visibility: "SHARED" },
      });
      let character = String.fromCodePoint(0x30000 + randomInt(4000));
      while (await prisma.kanji.findUnique({ where: { character } }))
        character = String.fromCodePoint(0x30000 + randomInt(4000));
      kanjiId = (await prisma.kanji.create({ data: { character } })).id;
      for (let i = 0; i < 21; i++) {
        wordIds.push(
          (
            await prisma.word.create({
              data: {
                text: `${marker}-${String(i).padStart(2, "0")}`,
                wordKanjis: {
                  create: [
                    { kanjiId, position: 0 },
                    { kanjiId, position: 1 },
                  ],
                },
                readings: { create: { kana: "かな", isPrimary: true } },
                senses: {
                  create: {
                    position: 1,
                    partOfSpeech: ["n"],
                    glosses: {
                      create: { lang: "vi", text: "Nghĩa", source: "local" },
                    },
                  },
                },
              },
            })
          ).id,
        );
      }
    }, 15000);

    afterAll(async () => {
      if (!prisma) return;
      await prisma.word.deleteMany({ where: { text: { startsWith: marker } } });
      if (kanjiId) await prisma.kanji.delete({ where: { id: kanjiId } });
      await prisma.readingPassage.deleteMany({
        where: { title: { startsWith: marker } },
      });
      await prisma.flashcardDeck.deleteMany({
        where: { name: { startsWith: marker } },
      });
      await prisma.user.deleteMany({
        where: { email: { startsWith: marker } },
      });
      await prisma.$disconnect();
    });

    it("pages filtered public Reading in the original order without losing excerpts or the tail", async () => {
      const ids: number[] = [];
      for (let page = 1; ; page++) {
        const { body } = await request(app)
          .get(`/reading?page=${page}&jlpt=5&includeExcerpt=true`)
          .expect(200);
        expect(body.pageSize).toBe(20);
        expect(body.passages.length).toBeLessThanOrEqual(20);
        for (const row of body.passages) {
          expect(row.jlpt).toBe(5);
          expect(row).not.toHaveProperty("content");
          ids.push(row.id);
          if (readingIds.includes(row.id))
            expect(row.excerpt).toBe(`${"𠮷".repeat(160)}…`);
        }
        if (page * body.pageSize >= body.total) break;
      }
      expect(ids.filter((id) => readingIds.includes(id))).toHaveLength(44);
      expect(new Set(ids).size).toBe(ids.length);
      const { body } = await request(app)
        .get("/reading?page=99999&jlpt=5")
        .expect(200);
      expect(body.passages).toEqual([]);
      expect(body.total).toBeGreaterThanOrEqual(44);
    });

    it("searches before paginating visible decks, treats wildcard characters literally, and enforces ownership", async () => {
      const path = `/decks/decks?keyword=${marker}`;
      const first = await request(app)
        .get(path)
        .set("x-test-viewer", "owner")
        .expect(200);
      const second = await request(app)
        .get(`${path}&page=2`)
        .set("x-test-viewer", "owner")
        .expect(200);
      expect(first.body.decks).toHaveLength(20);
      expect(second.body.decks).toHaveLength(3);
      expect(first.body.total).toBe(23);
      const decks = [...first.body.decks, ...second.body.decks];
      expect(new Set(decks.map((row) => row.id)).size).toBe(23);
      expect(decks.some((row) => row.name.endsWith("-private"))).toBe(false);
      expect(decks.filter((row) => row.canBulkDelete)).toHaveLength(22);
      const literal = await request(app)
        .get("/decks/decks")
        .query({ keyword: `${marker}-%_` })
        .set("x-test-viewer", "owner")
        .expect(200);
      expect(literal.body.decks).toHaveLength(1);
      await request(app).get(path).expect(401);
      await request(app)
        .get(`/decks/decks/${deckId}`)
        .set("x-test-viewer", "other")
        .expect(404);
      await request(app)
        .get(`/decks/decks/${deckId}/learning`)
        .set("x-test-viewer", "other")
        .expect(404);
      await request(app)
        .get(`/decks/decks/${deckId}/learning`)
        .set("x-test-viewer", "admin")
        .expect(403);
    });

    it("returns bounded ordered card pages for both detail and learning, including card 51", async () => {
      for (const suffix of ["", "/learning"]) {
        const path = `/decks/decks/${deckId}${suffix}`;
        const first = await request(app)
          .get(path)
          .set("x-test-viewer", "owner")
          .expect(200);
        const second = await request(app)
          .get(`${path}?page=2`)
          .set("x-test-viewer", "owner")
          .expect(200);
        expect(first.body.deck.cards).toHaveLength(50);
        expect(first.body.total).toBe(51);
        expect(
          second.body.deck.cards.map(
            (row: { position: number }) => row.position,
          ),
        ).toEqual([51]);
        expect(second.body.deck.cards[0].front).toBe("front-51");
      }
    });

    it("paginates distinct related Words despite two links per word", async () => {
      const first = await request(app).get(`/kanji/${kanjiId}`).expect(200);
      const second = await request(app)
        .get(`/kanji/${kanjiId}?page=2`)
        .expect(200);
      expect(first.body.total).toBe(21);
      expect(first.body.kanji.words).toHaveLength(20);
      expect(second.body.kanji.words).toHaveLength(1);
      expect(
        [...first.body.kanji.words, ...second.body.kanji.words].map(
          (row: { id: number }) => row.id,
        ),
      ).toEqual(wordIds);
      expect(second.body.kanji.words[0].meanings).toEqual(["Nghĩa"]);
    });

    it.each(["0", "-1", "1.5", "Infinity", "4294967296", "abc"])(
      "rejects invalid page %s at every boundary",
      async (page) => {
        for (const path of [
          "/reading",
          `/kanji/${kanjiId}`,
          "/decks/decks",
          `/decks/decks/${deckId}`,
          `/decks/decks/${deckId}/learning`,
        ]) {
          await request(app)
            .get(path)
            .query({ page })
            .set("x-test-viewer", "owner")
            .expect(400);
        }
      },
    );
  },
);
