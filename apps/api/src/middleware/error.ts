import type { ErrorRequestHandler, RequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { errorResponseSchema } from "@app/shared";
import { isDatabaseConnectionError } from "../lib/database-errors.js";
import { AppError, databaseUnavailable } from "../errors.js";

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(
    errorResponseSchema.parse({
      error: { code: "NOT_FOUND", message: "Not found" },
    }),
  );
};

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof AppError) {
    res.status(err.status).json(
      errorResponseSchema.parse({
        error: { code: err.code, message: err.message },
      }),
    );
    return;
  }

  if (
    err instanceof multer.MulterError &&
    req.path === "/api/users/me/avatar"
  ) {
    res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
      error: {
        code: "BAD_REQUEST",
        message: "File ảnh không hợp lệ hoặc vượt quá 2 MiB.",
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues.map((i) => i.message).join(", ");
    res.status(400).json(
      errorResponseSchema.parse({
        error: { code: "BAD_REQUEST", message },
      }),
    );
    return;
  }

  if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") {
    res.status(err.type === "entity.too.large" ? 413 : 400).json({
      error: {
        code: "BAD_REQUEST",
        message:
          err.type === "entity.too.large"
            ? "Yêu cầu vượt quá giới hạn kích thước."
            : "JSON không hợp lệ.",
      },
    });
    return;
  }
  if (isDatabaseConnectionError(err)) {
    const error = databaseUnavailable();
    res
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } });
    return;
  }

  console.error(err);
  res.status(500).json(
    errorResponseSchema.parse({
      error: { code: "INTERNAL", message: "Internal server error" },
    }),
  );
};
