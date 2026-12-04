import { Router, type Request, type Response } from "express";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import multer from "multer";
import { z } from "zod";
import {
  CONTENT_IMPORT_FILE_BYTES,
  CONTENT_IMPORT_KINDS,
  CONTENT_IMPORT_MANIFEST,
  CONTENT_IMPORT_PREVIEW_HEADER,
  CONTENT_IMPORT_RUN_HEADER,
} from "@app/shared";
import { badRequest, unauthorized, AppError } from "../../errors.js";
import { requireRole } from "../../middleware/auth.js";
import {
  previewContentImport,
  verifyImportPreview,
  type ContentImportUploads,
} from "./content-import-preview.service.js";
import {
  applyContentImport,
  getContentImportRun,
} from "./content-import-apply.service.js";

const router = Router();
const acceptedNames = new Set([
  ...CONTENT_IMPORT_KINDS.map((kind) => `${kind}.ndjson`),
  CONTENT_IMPORT_MANIFEST,
]);

function receiveUpload(req: Request, res: Response, directory: string) {
  const receive = multer({
    dest: directory,
    preservePath: true,
    limits: {
      fileSize: CONTENT_IMPORT_FILE_BYTES,
      files: acceptedNames.size,
      fields: 0,
      parts: acceptedNames.size + 1,
    },
    fileFilter: (_request, file, callback) => {
      if (!acceptedNames.has(file.originalname)) {
        callback(
          badRequest("Tên tệp không thuộc định dạng nhập dữ liệu được hỗ trợ."),
        );
        return;
      }
      callback(null, true);
    },
  }).array("files", acceptedNames.size);

  return new Promise<Express.Multer.File[]>((resolve, reject) => {
    receive(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        reject(
          badRequest(
            error.code === "LIMIT_FILE_SIZE"
              ? "Mỗi tệp NDJSON không được vượt quá 4 MiB."
              : "Yêu cầu tải tệp vượt giới hạn hoặc chứa trường không hợp lệ.",
          ),
        );
      } else if (error) {
        reject(
          error instanceof AppError
            ? error
            : badRequest("Không thể đọc dữ liệu tải lên."),
        );
      } else {
        resolve(Array.isArray(req.files) ? req.files : []);
      }
    });
  });
}

async function withUpload<T>(
  req: Request,
  res: Response,
  operation: (uploads: ContentImportUploads) => Promise<T>,
) {
  if (!req.is("multipart/form-data"))
    throw badRequest("Vui lòng tải tệp bằng biểu mẫu nhập dữ liệu.");
  const directory = await mkdtemp(join(tmpdir(), "yume-content-import-"));
  try {
    const files = await receiveUpload(req, res, directory);
    const uploads = new Map(
      files.map((file) => [
        file.originalname,
        { path: file.path, size: file.size },
      ]),
    );
    if (uploads.size !== files.length)
      throw badRequest("Mỗi tên tệp chỉ được tải lên một lần.");
    if (!CONTENT_IMPORT_KINDS.some((kind) => uploads.has(`${kind}.ndjson`))) {
      throw badRequest("Vui lòng tải lên ít nhất một tệp NDJSON.");
    }

    return await operation(uploads);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const runIdSchema = z.uuidv4();

router.post("/preview", requireRole("ADMIN"), async (req, res) => {
  const actorId = req.user?.id;
  if (!actorId) throw unauthorized();
  const preview = await withUpload(req, res, (uploads) =>
    previewContentImport(actorId, uploads),
  );
  res.set("Cache-Control", "no-store").json(preview);
});

router.post("/apply", requireRole("ADMIN"), async (req, res) => {
  const actorId = req.user?.id;
  if (!actorId) throw unauthorized();
  const id = runIdSchema.parse(req.get(CONTENT_IMPORT_RUN_HEADER));
  const token = req.get(CONTENT_IMPORT_PREVIEW_HEADER);
  if (!token)
    throw badRequest("Hãy xem trước các tệp trước khi xác nhận nhập.");
  verifyImportPreview(token, actorId);

  const run = await withUpload(req, res, (uploads) =>
    applyContentImport(actorId, id, token, uploads),
  );
  res.set("Cache-Control", "no-store").json(run);
});

router.get("/runs/:id", requireRole("ADMIN"), async (req, res) => {
  const actorId = req.user?.id;
  if (!actorId) throw unauthorized();
  const id = runIdSchema.parse(req.params.id);
  const run = await getContentImportRun(actorId, id);
  res.set("Cache-Control", "no-store").json(run);
});

export default router;
