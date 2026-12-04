import "dotenv/config";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

import {
  ImportLineError,
  kinds,
  readImportEntries,
  type Entry,
  type Kind,
} from "../src/modules/content-import/content-import-format.js";
import {
  CONTENT_IMPORT_BATCH_SIZE,
  processImportBatch,
} from "../src/modules/content-import/content-import-execution.js";

async function* readEntries(directory: string) {
  for (const kind of kinds) {
    try {
      yield* readImportEntries(kind, join(directory, `${kind}.ndjson`));
    } catch (error) {
      if (error instanceof ImportLineError) {
        throw new Error(`${kind}.ndjson:${error.line}: ${error.message}`, {
          cause: error,
        });
      }
      throw error;
    }
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { apply: { type: "boolean" } },
    allowPositionals: true,
  });
  const [directory] = positionals;
  if (!directory || positionals.length !== 1) {
    throw new Error(
      "Usage: pnpm db:import-content /absolute/path/to/data [--apply]",
    );
  }

  const seen = new Map<Kind, Set<string>>(
    kinds.map((kind) => [kind, new Set()]),
  );
  let valid = 0;
  let rejected = 0;
  for await (const entry of readEntries(directory)) {
    const location = `${entry.kind}.ndjson:${entry.line}`;
    if ("error" in entry) {
      rejected++;
      console.error(`${location}: ${entry.error}`);
      continue;
    }
    const ids = seen.get(entry.kind)!;
    if (ids.has(entry.record.sourceId)) {
      rejected++;
      console.error(
        `${location}: duplicate sourceId ${JSON.stringify(entry.record.sourceId)}`,
      );
      continue;
    }
    ids.add(entry.record.sourceId);
    valid++;
  }
  seen.clear();
  console.log(JSON.stringify({ valid, rejected }));
  if (rejected) {
    process.exitCode = 1;
    return;
  }
  if (!values.apply) return;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString)
    throw new Error("DATABASE_URL is required for --apply.");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  const totals = { imported: 0, skipped: 0, conflict: 0 };
  let batch: Entry[] = [];

  async function commitBatch() {
    if (!batch.length) return;
    const outcomes = await processImportBatch(prisma, batch);
    for (const [index, outcome] of outcomes.entries()) {
      totals[outcome]++;
      if (outcome === "conflict") {
        const { kind, line, record } = batch[index];
        console.error(
          `${kind}.ndjson:${line}: conflict for ${JSON.stringify(record.sourceId)}`,
        );
      }
    }
    batch = [];
  }

  try {
    for await (const entry of readEntries(directory)) {
      if ("error" in entry)
        throw new Error(
          `${entry.kind}.ndjson:${entry.line}: input changed after validation`,
        );
      batch.push(entry);
      if (batch.length === CONTENT_IMPORT_BATCH_SIZE) await commitBatch();
    }
    await commitBatch();
  } finally {
    console.log(JSON.stringify(totals));
    await prisma.$disconnect();
  }
  if (totals.conflict) process.exitCode = 1;
}

main().catch((error: unknown) => {
  // Avoid logging driver details that may include database configuration.
  const message =
    error instanceof Error && error.name === "Error"
      ? error.message
      : "Import failed. Check the input, database connection, and applied migrations.";
  console.error(message);
  process.exitCode = 1;
});
