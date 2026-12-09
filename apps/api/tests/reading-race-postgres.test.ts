import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { describe, expect, it } from "vitest";

// Advisory gates in fixture-only triggers give both operation orders a precise
// database barrier; no timing assumptions about request scheduling are needed.
describe.skipIf(process.env.READING_RACE_DB_TEST !== "1")(
  "reading submission races on PostgreSQL",
  () => {
    it.each(["edit-first", "submit-first"] as const)(
      "handles %s without partial results or foreign-key errors",
      async (order) => {
        const { prisma } = await import("../src/lib/prisma.js");
        const { submitReadingQuiz, updateReading } =
          await import("../src/modules/reading/reading.service.js");
        const user = await prisma.user.create({
          data: {
            email: `${randomUUID()}@example.test`,
            displayName: "Reading race",
            passwordHash: "fixture",
          },
        });
        const question = {
          question: "Question",
          options: ["A", "B", "C", "D"],
          correctIndex: 0,
          position: 1,
        };
        const passage = await prisma.readingPassage.create({
          data: {
            title: randomUUID(),
            content: "Text",
            questions: { create: question },
          },
          include: { questions: true },
        });
        const name = `reading_gate_${randomUUID().replaceAll("-", "")}`;
        const table =
          order === "edit-first" ? "reading_passages" : "reading_results";
        const event = order === "edit-first" ? "UPDATE" : "INSERT";
        const column = order === "edit-first" ? "id" : "passageId";
        const gate = new Client({ connectionString: process.env.DATABASE_URL });
        let submission:
          | Promise<
              | { value: Awaited<ReturnType<typeof submitReadingQuiz>> }
              | { error: unknown }
            >
          | undefined;
        let edit: ReturnType<typeof updateReading> | undefined;
        try {
          await gate.connect();
          await gate.query("SELECT pg_advisory_lock(93201, $1)", [passage.id]);
          await prisma.$executeRawUnsafe(
            `CREATE FUNCTION "${name}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."${column}" = ${passage.id} THEN PERFORM pg_advisory_xact_lock(93201, ${passage.id}); END IF; RETURN NEW; END $$`,
          );
          await prisma.$executeRawUnsafe(
            `CREATE TRIGGER "${name}" BEFORE ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION "${name}"()`,
          );
          const submit = () =>
            settle(
              submitReadingQuiz(user.id, passage.id, 3, [
                { questionId: passage.questions[0].id, selectedOption: 0 },
              ]),
            );
          const replace = () =>
            updateReading(passage.id, {
              title: passage.title,
              content: passage.content,
              questions: [{ ...question, question: "Replacement" }],
            });
          if (order === "edit-first") edit = replace();
          else submission = submit();
          await waitForGate(gate, passage.id);
          if (order === "edit-first") submission = submit();
          else edit = replace();
          await gate.query("SELECT pg_advisory_unlock(93201, $1)", [
            passage.id,
          ]);
          await edit;
          const outcome = await submission!;
          if (order === "edit-first") {
            expect(outcome).toMatchObject({ error: { status: 409 } });
            expect(
              await prisma.readingResult.count({
                where: { passageId: passage.id },
              }),
            ).toBe(0);
          } else {
            expect(outcome).toMatchObject({
              value: {
                result: { score: 10, correctCount: 1, totalCount: 1 },
                details: [{ isCorrect: true }],
              },
            });
            // Preserve the documented question-replacement cascade: summaries stay,
            // while details for replaced questions are removed by the later edit.
            const results = await prisma.readingResult.findMany({
              where: { passageId: passage.id },
              include: { details: true },
            });
            expect(results).toHaveLength(1);
            expect(results[0].details).toEqual([]);
          }
        } finally {
          await gate.query("SELECT pg_advisory_unlock_all()").catch(() => {});
          await Promise.allSettled([submission, edit]);
          await prisma.$executeRawUnsafe(
            `DROP TRIGGER IF EXISTS "${name}" ON ${table}`,
          );
          await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${name}"()`);
          await gate.end();
          await prisma.readingPassage.delete({ where: { id: passage.id } });
          await prisma.user.delete({ where: { id: user.id } });
          await prisma.$disconnect();
        }
      },
      20_000,
    );
  },
);
async function settle<T>(
  promise: Promise<T>,
): Promise<{ value: T } | { error: unknown }> {
  try {
    return { value: await promise };
  } catch (error) {
    return { error };
  }
}
async function waitForGate(client: Client, id: number) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await client.query(
      "SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 93201 AND objid = $1::oid AND NOT granted",
      [id],
    );
    if (result.rowCount) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Operation did not reach the database barrier");
}
