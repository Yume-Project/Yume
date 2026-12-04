import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  CONTENT_IMPORT_MANIFEST,
  CONTENT_IMPORT_MANIFEST_BYTES,
  CONTENT_IMPORT_RECORD_LIMIT,
  type ContentImportPreview,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import { prisma } from "../../lib/prisma.js";
import { Prisma } from "../../../generated/prisma/client.js";
import {
  ImportLineError,
  kinds,
  readImportEntries,
  toCandidate,
  type Candidate,
  type Kind,
} from "./content-import-format.js";
import { findContentConflicts } from "./content-import-conflicts.js";

const diagnosticsLimit = 100;
const diagnosticMessageLimit = 500;
const lookupBatchSize = 100;
const previewLifetimeMs = 15 * 60 * 1000;
const signingKey = process.env.CONTENT_IMPORT_PREVIEW_SECRET || randomBytes(32);

function addOccurrence(counts: Map<string, number>, key: string) {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function readProvenance(bytes: Buffer): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw badRequest("manifest.json phải là JSON hợp lệ, mã hóa UTF-8.");
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw badRequest("manifest.json phải chứa một đối tượng JSON.");
  }

  const stack = [{ value, depth: 1 }];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) break;
    if (current.depth > 16)
      throw badRequest("manifest.json có quá nhiều cấp lồng nhau.");
    for (const child of Object.values(current.value)) {
      if (child && typeof child === "object") {
        stack.push({ value: child, depth: current.depth + 1 });
      }
    }
  }

  return value as Record<string, unknown>;
}

function signPreview(actorId: number, files: [string, string][]) {
  const payload = Buffer.from(
    JSON.stringify({
      version: 1,
      actorId,
      expiresAt: Date.now() + previewLifetimeMs,
      files,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", signingKey)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

type UploadFile = { path: string; size: number };

export async function previewContentImport(
  actorId: number,
  uploads: ReadonlyMap<string, UploadFile>,
): Promise<ContentImportPreview> {
  const fingerprints: [string, string][] = [];
  const manifest = uploads.get(CONTENT_IMPORT_MANIFEST);
  let provenance = null;
  if (manifest) {
    if (manifest.size > CONTENT_IMPORT_MANIFEST_BYTES) {
      throw badRequest("manifest.json vượt quá 64 KiB.");
    }
    const bytes = await readFile(manifest.path);
    provenance = readProvenance(bytes);
    fingerprints.push([
      CONTENT_IMPORT_MANIFEST,
      createHash("sha256").update(bytes).digest("hex"),
    ]);
  }

  const counts = {
    total: 0,
    valid: 0,
    invalid: 0,
    new: 0,
    unchanged: 0,
    duplicate: 0,
    conflict: 0,
  };
  const diagnostics: ContentImportPreview["diagnostics"] = [];
  let omittedDiagnostics = 0;

  function report(kind: Kind, line: number, message: string) {
    if (diagnostics.length >= diagnosticsLimit) {
      omittedDiagnostics++;
      return;
    }
    diagnostics.push({
      file: `${kind}.ndjson`,
      line,
      message:
        message.length > diagnosticMessageLimit
          ? `${message.slice(0, diagnosticMessageLimit)}…`
          : message,
    });
  }

  function countRecord() {
    counts.total++;
    if (counts.total > CONTENT_IMPORT_RECORD_LIMIT) {
      throw badRequest("Mỗi lần xem trước hỗ trợ tối đa 10.000 bản ghi.");
    }
  }

  const candidates = new Map<Kind, Candidate[]>();
  for (const kind of kinds) {
    const fileName = `${kind}.ndjson`;
    const file = uploads.get(fileName);
    if (!file) continue;

    const hash = createHash("sha256");
    const records: Candidate[] = [];
    const sourceCounts = new Map<string, number>();
    const naturalCounts = new Map<string, number>();
    try {
      for await (const entry of readImportEntries(kind, file.path, (chunk) =>
        hash.update(chunk),
      )) {
        countRecord();
        if ("error" in entry) {
          counts.invalid++;
          report(kind, entry.line, entry.error);
          continue;
        }
        counts.valid++;
        const candidate = toCandidate(entry);
        addOccurrence(sourceCounts, candidate.sourceId);
        addOccurrence(naturalCounts, candidate.naturalKey);
        records.push(candidate);
      }
      fingerprints.push([fileName, hash.digest("hex")]);
    } catch (error) {
      if (error instanceof ImportLineError) {
        // A truncated scan cannot give complete totals for the upload.
        throw badRequest(`${fileName}:${error.line}: ${error.message}`);
      }
      throw error;
    }

    const unique = records.filter(({ sourceId, naturalKey, line }) => {
      const sourceDuplicate = (sourceCounts.get(sourceId) ?? 0) > 1;
      const naturalDuplicate = (naturalCounts.get(naturalKey) ?? 0) > 1;
      if (!sourceDuplicate && !naturalDuplicate) return true;
      counts.duplicate++;
      report(
        kind,
        line,
        sourceDuplicate
          ? "Mã nguồn bị trùng trong tệp tải lên."
          : "Khóa nội dung bị trùng trong tệp tải lên.",
      );
      return false;
    });
    if (unique.length > 0) candidates.set(kind, unique);
  }

  if (counts.total === 0)
    throw badRequest("Tệp tải lên chưa có bản ghi NDJSON.");

  if (candidates.size > 0) {
    await prisma.$transaction(
      async (tx) => {
        for (const [kind, records] of candidates) {
          for (
            let offset = 0;
            offset < records.length;
            offset += lookupBatchSize
          ) {
            const batch = records.slice(offset, offset + lookupBatchSize);
            const receipts = await tx.contentImportReceipt.findMany({
              where: {
                kind,
                sourceId: { in: batch.map(({ sourceId }) => sourceId) },
              },
              select: { sourceId: true, digest: true },
            });
            const receiptDigests = new Map(
              receipts.map(({ sourceId, digest }) => [sourceId, digest]),
            );
            const unprocessed = batch.filter(
              ({ sourceId }) => !receiptDigests.has(sourceId),
            );
            const conflicts =
              unprocessed.length > 0
                ? await findContentConflicts(tx, kind, unprocessed)
                : new Set<string>();

            for (const { sourceId, digest, line } of batch) {
              const priorDigest = receiptDigests.get(sourceId);
              if (priorDigest === digest) {
                counts.unchanged++;
              } else if (priorDigest !== undefined || conflicts.has(sourceId)) {
                counts.conflict++;
                report(
                  kind,
                  line,
                  priorDigest !== undefined
                    ? "Mã nguồn đã được nhập với nội dung khác."
                    : "Khóa nội dung hoặc mã nguồn đã tồn tại trong danh mục.",
                );
              } else {
                counts.new++;
              }
            }
          }
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30_000,
      },
    );
  }

  return {
    counts,
    diagnostics,
    omittedDiagnostics,
    provenance,
    previewToken:
      counts.invalid === 0 && counts.duplicate === 0
        ? signPreview(actorId, fingerprints)
        : null,
  };
}
