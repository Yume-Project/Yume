import { createHash } from "node:crypto";
import { z } from "zod";
import {
  CONTENT_IMPORT_APPLY_BYTES,
  CONTENT_IMPORT_APPLY_RECORD_LIMIT,
  type ContentImportDiagnostics,
  type ContentImportRun,
} from "@app/shared";
import { badRequest, conflict, notFound } from "../../errors.js";
import { prisma } from "../../lib/prisma.js";
import {
  Prisma,
  type ContentImportRun as StoredRun,
} from "../../../generated/prisma/client.js";
import {
  CONTENT_IMPORT_BATCH_SIZE,
  processImportBatch,
  type ImportOutcome,
} from "./content-import-execution.js";
import type { Entry } from "./content-import-format.js";
import {
  inspectContentUpload,
  verifyImportPreview,
  type ContentImportUploads,
} from "./content-import-preview.service.js";

const requestBudgetMs = 40_000;
const batchTimeoutMs = 8_000;
const staleAfterMs = 120_000;
const diagnosticLimit = 100;
const diagnosticsSchema = z
  .array(
    z.object({
      file: z.string(),
      line: z.number().int().positive(),
      message: z.string(),
    }),
  )
  .max(diagnosticLimit);

function runResponse(run: StoredRun): ContentImportRun {
  return {
    id: run.id,
    status: run.status,
    total: run.total,
    imported: run.imported,
    skipped: run.skipped,
    conflict: run.conflict,
    failed: run.failed,
    diagnostics: diagnosticsSchema.parse(run.diagnostics),
    omittedDiagnostics: run.omittedDiagnostics,
    message: run.message,
    createdAt: run.createdAt.toISOString(),
    updatedAt: run.updatedAt.toISOString(),
  };
}

function processed(run: StoredRun) {
  return run.imported + run.skipped + run.conflict;
}

export async function getContentImportRun(actorId: number, id: string) {
  const where = { id, actorId };
  const run = await prisma.contentImportRun.findFirst({ where });
  if (!run) throw notFound("Không tìm thấy lượt nhập dữ liệu.");
  const staleBefore = new Date(Date.now() - staleAfterMs);
  if (run.status !== "RUNNING" || run.updatedAt >= staleBefore)
    return runResponse(run);

  await prisma.contentImportRun.updateMany({
    where: { ...where, status: "RUNNING", updatedAt: { lt: staleBefore } },
    data: {
      status: processed(run) ? "PARTIAL" : "FAILED",
      message:
        "Lượt nhập đã bị gián đoạn. Hãy xem trước và nhập lại các tệp để tiếp tục.",
    },
  });
  return runResponse(await prisma.contentImportRun.findFirstOrThrow({ where }));
}

function batchProgress(
  run: StoredRun,
  entries: Entry[],
  outcomes: ImportOutcome[],
) {
  const diagnostics: ContentImportDiagnostics[] = diagnosticsSchema.parse(
    run.diagnostics,
  );
  let omittedDiagnostics = run.omittedDiagnostics;
  const totals = {
    imported: run.imported,
    skipped: run.skipped,
    conflict: run.conflict,
  };
  for (const [index, outcome] of outcomes.entries()) {
    totals[outcome]++;
    if (outcome === "conflict") {
      const { kind, line } = entries[index];
      if (diagnostics.length < diagnosticLimit) {
        diagnostics.push({
          file: `${kind}.ndjson`,
          line,
          message: "Mã nguồn hoặc khóa nội dung xung đột với dữ liệu hiện có.",
        });
      } else {
        omittedDiagnostics++;
      }
    }
  }
  return { ...totals, diagnostics, omittedDiagnostics };
}

export async function applyContentImport(
  actorId: number,
  runId: string,
  token: string,
  uploads: ContentImportUploads,
) {
  const binding = verifyImportPreview(token, actorId);
  const bytes = [...uploads.values()].reduce(
    (total, file) => total + file.size,
    0,
  );
  if (bytes > CONTENT_IMPORT_APPLY_BYTES) {
    throw badRequest(
      "Mỗi lượt nhập trên web hỗ trợ tối đa 8 MiB. Hãy chia nhỏ dữ liệu hoặc dùng CLI.",
    );
  }

  const entries: Entry[] = [];
  const inspected = await inspectContentUpload(
    uploads,
    CONTENT_IMPORT_APPLY_RECORD_LIMIT,
    (entry) => entries.push(entry),
  );
  const fingerprints = JSON.stringify(inspected.fingerprints);
  if (fingerprints !== JSON.stringify(binding.files)) {
    throw badRequest(
      "Tệp tải lên khác với bản đã xem trước. Hãy xem trước lại.",
    );
  }
  if (
    inspected.counts.invalid ||
    inspected.counts.duplicate ||
    binding.expiresAt <= Date.now()
  ) {
    throw badRequest(
      "Bản xem trước không còn hợp lệ. Hãy kiểm tra tệp và xem trước lại.",
    );
  }

  let run: StoredRun;
  try {
    run = await prisma.contentImportRun.create({
      data: {
        id: runId,
        actorId,
        total: entries.length,
        uploadDigest: createHash("sha256").update(fingerprints).digest("hex"),
        provenance: inspected.provenance ?? Prisma.DbNull,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw conflict(
        "Lượt nhập này đã được gửi. Hãy kiểm tra tiến độ trước khi thử lại.",
      );
    }
    throw error;
  }

  const startedAt = Date.now();
  const running = { id: run.id, status: "RUNNING" as const };
  let failed = 0;
  let message =
    "Đã tạm dừng để giữ lượt nhập trong giới hạn thời gian. Bạn có thể nhập lại các tệp để tiếp tục.";
  let failureLocation: ContentImportDiagnostics | undefined;
  try {
    for (
      let offset = 0;
      offset < entries.length;
      offset += CONTENT_IMPORT_BATCH_SIZE
    ) {
      const remaining = requestBudgetMs - (Date.now() - startedAt);
      if (remaining < 1_000) break;
      const batch = entries.slice(offset, offset + CONTENT_IMPORT_BATCH_SIZE);
      const lastBatch = offset + batch.length === entries.length;
      failed = batch.length;
      failureLocation = {
        file: `${batch[0].kind}.ndjson`,
        line: batch[0].line,
        message:
          "Lô bắt đầu ở dòng này đã được hoàn tác. Hãy kiểm tra xung đột và thử lại.",
      };
      // Replace the in-memory snapshot only after PostgreSQL confirms the commit.
      let nextRun = run;
      await processImportBatch(prisma, batch, {
        timeout: Math.min(remaining, batchTimeoutMs),
        saveProgress: async (tx, outcomes) => {
          const counts = { imported: 0, skipped: 0, conflict: 0 };
          for (const outcome of outcomes) counts[outcome]++;
          await tx.adminAuditLog.create({
            data: {
              actorId,
              action: "WEB_IMPORT_BATCH",
              changes: [
                {
                  id: Math.floor(offset / CONTENT_IMPORT_BATCH_SIZE) + 1,
                  runId,
                  contentTypes: [...new Set(batch.map((entry) => entry.kind))],
                  recordCount: batch.length,
                  ...counts,
                },
              ],
            },
          });
          nextRun = await tx.contentImportRun.update({
            where: running,
            data: {
              ...batchProgress(run, batch, outcomes),
              status: lastBatch ? "COMPLETED" : "RUNNING",
            },
          });
        },
      });
      run = nextRun;
      failed = 0;
      failureLocation = undefined;
    }
  } catch {
    message =
      "Không thể xử lý một lô. Các bản ghi đã lưu vẫn được giữ. Hãy kiểm tra tệp và thử lại.";
  }

  if (run.status === "RUNNING") {
    // Read persisted counts in case the commit succeeded but the client lost its acknowledgement.
    run = await prisma.$transaction(async (tx) => {
      const latest = await tx.contentImportRun.findUniqueOrThrow({
        where: { id: runId },
      });
      if (latest.status !== "RUNNING") return latest;
      const diagnostics = diagnosticsSchema.parse(latest.diagnostics);
      const failedCount = processed(latest) === processed(run) ? failed : 0;
      const reportFailure = failedCount > 0 ? failureLocation : undefined;
      const omitted =
        reportFailure && diagnostics.length >= diagnosticLimit ? 1 : 0;
      if (reportFailure && !omitted) diagnostics.push(reportFailure);
      return tx.contentImportRun.update({
        where: running,
        data: {
          status: processed(latest) ? "PARTIAL" : "FAILED",
          failed: failedCount,
          diagnostics,
          omittedDiagnostics: latest.omittedDiagnostics + omitted,
          message,
        },
      });
    });
  }

  console.info(
    JSON.stringify({
      event: "content_import_finished",
      runId,
      status: run.status,
      imported: run.imported,
      skipped: run.skipped,
      conflict: run.conflict,
      failed: run.failed,
      durationMs: Date.now() - startedAt,
    }),
  );
  return runResponse(run);
}
