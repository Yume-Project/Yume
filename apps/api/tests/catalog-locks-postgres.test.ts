import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

describe.skipIf(process.env.AUTH_RACE_DB_TEST !== "1")(
  "single-item catalog row locks on PostgreSQL",
  () => {
    it("lets unrelated Vocabulary, Grammar and Kanji edits finish while a same-row edit waits", async () => {
      const { prisma } = await import("../src/lib/prisma.js");
      const { updateWord } =
        await import("../src/modules/words/words.service.js");
      const { updateGrammar } =
        await import("../src/modules/grammar/grammar.service.js");
      const { updateKanji } =
        await import("../src/modules/kanji/kanji.service.js");
      const marker = randomUUID();
      const words = await Promise.all(
        [1, 2].map((n) => prisma.word.create({ data: { text: marker + n } })),
      );
      const grammars = await Promise.all(
        [1, 2].map((n) =>
          prisma.grammar.create({
            data: {
              title: marker + n,
              pattern: marker + n,
              meaning: "Meaning",
            },
          }),
        ),
      );
      const kanji = await Promise.all(
        [1, 2].map((n) =>
          prisma.kanji.create({ data: { character: marker + n } }),
        ),
      );
      const actorId = 19305;
      try {
        const cases = [
          {
            table: "words",
            rows: words,
            update: (id: number) =>
              updateWord(
                id,
                {
                  text: marker,
                  jlpt: 5,
                  readings: [{ kana: "かな", isPrimary: true }],
                  senses: [
                    {
                      position: 1,
                      partOfSpeech: ["n"],
                      glosses: [{ lang: "vi", text: "Nghĩa" }],
                    },
                  ],
                },
                actorId,
              ),
          },
          {
            table: "grammars",
            rows: grammars,
            update: (id: number) =>
              updateGrammar(id, { meaning: "Updated" }, actorId),
          },
          {
            table: "kanji",
            rows: kanji,
            update: (id: number) =>
              // Keep rename targets separate from initial fixture names. Concurrent
              // inserts do not guarantee that array positions match database IDs.
              updateKanji(
                id,
                { character: `${marker}-updated-${id}`, jlpt: 5 },
                actorId,
              ),
          },
        ];
        for (const item of cases) {
          let ready!: (pid: number) => void;
          let release!: () => void;
          const gate = new Promise<void>((resolve) => {
            release = resolve;
          });
          const locked = new Promise<number>((resolve) => {
            ready = resolve;
          });
          const blocker = prisma.$transaction(
            async (tx) => {
              await tx.$executeRawUnsafe(
                `SELECT id FROM ${item.table} WHERE id = $1 FOR UPDATE`,
                item.rows[0].id,
              );
              const [record] = await tx.$queryRaw<
                { pid: number }[]
              >`SELECT pg_backend_pid() AS pid`;
              ready(record.pid);
              await gate;
            },
            { timeout: 15_000 },
          );
          let waiting: Promise<unknown> | undefined;
          try {
            const pid = await locked;
            waiting = item.update(item.rows[0].id);
            // Ensure the first edit is actually queued before testing the other row.
            for (let attempt = 0; ; attempt++) {
              const [result] = await prisma.$queryRaw<
                { blocked: boolean }[]
              >`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE ${pid} = ANY(pg_blocking_pids(pid))) AS blocked`;
              if (result.blocked) break;
              if (attempt > 100)
                throw new Error("Edit did not reach the row-lock barrier");
              await new Promise((resolve) => setTimeout(resolve, 10));
            }
            await expect(
              deadline<unknown>(item.update(item.rows[1].id)),
            ).resolves.toBeDefined();
          } finally {
            release();
            await blocker;
            await waiting;
          }
        }
      } finally {
        await prisma.word.deleteMany({
          where: { id: { in: words.map((w) => w.id) } },
        });
        await prisma.grammar.deleteMany({
          where: { id: { in: grammars.map((w) => w.id) } },
        });
        await prisma.kanji.deleteMany({
          where: { id: { in: kanji.map((w) => w.id) } },
        });
        await prisma.adminAuditLog.deleteMany({ where: { actorId } });
        await prisma.$disconnect();
      }
    }, 30_000);
  },
);
async function deadline<T>(promise: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Unrelated row edit was blocked")),
          3_000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
