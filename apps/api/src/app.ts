import adminAuditRouter from "./modules/admin-audit/admin-audit.routes.js";
import authRouter from "./routes/auth.js";

import usersRouter from "./modules/users/users.routes.js";
import profileRouter from "./modules/profile/profile.routes.js";
import notificationsRouter from "./modules/notifications/notifications.routes.js";
import kanjiRouter from "./modules/kanji/kanji.routes.js";
import readingRouter from "./modules/reading/reading.routes.js";
import wordsRouter from "./modules/words/words.routes.js";
import grammarRouter from "./modules/grammar/grammar.routes.js";
import grammarAdminRouter from "./modules/grammar/grammar-admin.routes.js";
import flashcardsRouter from "./modules/flashcards/flashcards.routes.js";

import express from "express";
import {
  createAuthRateLimits,
  requireTrustedOrigin,
} from "./middleware/request-protection.js";
import helmet from "helmet";
import { loadSession } from "./middleware/load-session.js";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  CONTENT_IMPORT_PREVIEW_HEADER,
  CONTENT_IMPORT_RUN_HEADER,
  healthResponseSchema,
} from "@app/shared";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import cors from "cors";
import cookieParser from "cookie-parser";
import contentImportRouter from "./modules/content-import/content-import.routes.js";
import dashboardRouter from "./modules/dashboard/dashboard.routes.js";
import { checkDatabaseReady } from "./lib/readiness.js";
export function createApp({
  isDraining = () => false,
  checkReady = checkDatabaseReady,
}: {
  isDraining?: () => boolean;
  checkReady?: () => Promise<void>;
} = {}) {
  const app = express();
  const proxyHops = Number(
    process.env.TRUST_PROXY_HOPS ??
      (process.env.NODE_ENV === "production" ? 1 : 0),
  );
  if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5)
    throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 5");
  app.set("trust proxy", proxyHops);
  const webBaseUrl = process.env.WEB_BASE_URL;
  const webDistDir = process.env.WEB_DIST_DIR;

  app.use(
    cors({
      origin: webBaseUrl ? new URL(webBaseUrl).origin : false,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        CONTENT_IMPORT_PREVIEW_HEADER,
        CONTENT_IMPORT_RUN_HEADER,
      ],
    }),
  );

  app.use(
    webDistDir
      ? helmet({
          contentSecurityPolicy: {
            directives: {
              fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
              styleSrc: [
                "'self'",
                "'unsafe-inline'",
                "https://fonts.googleapis.com",
              ],
              upgradeInsecureRequests: null,
            },
          },
        })
      : helmet(),
  );
  app.get("/api/health", (req, res) => {
    if (process.env.HEALTH_LOG_ENABLED === "true") {
      const startedAt = performance.now();
      res.once("finish", () => {
        console.info(
          JSON.stringify({
            event: "health_ping",
            method: req.method,
            path: "/api/health",
            status: res.statusCode,
            durationMs: Math.round(performance.now() - startedAt),
          }),
        );
      });
    }
    res.json(healthResponseSchema.parse({ status: "ok" }));
  });

  app.get("/api/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    if (isDraining()) {
      res.status(503).json({ status: "draining" });
      return;
    }
    try {
      await checkReady();
      // Shutdown may have started while the probe was awaiting the database.
      const draining = isDraining();
      res
        .status(draining ? 503 : 200)
        .json({ status: draining ? "draining" : "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.use((_req, res, next) => {
    if (isDraining()) {
      res.set("Connection", "close").status(503).json({ status: "draining" });
      return;
    }
    next();
  });
  app.use(
    requireTrustedOrigin(webBaseUrl ? new URL(webBaseUrl).origin : undefined),
  );
  app.use(createAuthRateLimits());
  app.use(express.json());
  app.use(cookieParser());
  app.use(loadSession);
  app.use("/api/auth", authRouter);
  app.use("/api/admin/users", usersRouter);
  app.use("/api/kanji", kanjiRouter);
  app.use("/api/reading", readingRouter);
  app.use("/api/words", wordsRouter);
  app.use("/api/flashcards", flashcardsRouter);
  app.use("/api/grammar", grammarRouter);
  app.use("/api/admin/grammar", grammarAdminRouter);
  app.use("/api/users/me", profileRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use(
    "/uploads",
    (req, res, next) => {
      // Also block active content left by uploads made before image validation.
      if (!/\.(?:png|jpe?g|webp)$/i.test(req.path)) {
        notFoundHandler(req, res, next);
        return;
      }
      next();
    },
    express.static(path.join(process.cwd(), "uploads"), {
      setHeaders(res) {
        res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
        res.setHeader("X-Content-Type-Options", "nosniff");
      },
    }),
  );
  app.use("/api/admin/dashboard", dashboardRouter);
  app.use("/api/admin/audit-logs", adminAuditRouter);
  app.use("/api/admin/content-import", contentImportRouter);

  if (webDistDir) {
    const webRoot = path.resolve(webDistDir);
    app.use(["/api", "/uploads"], notFoundHandler);
    app.use(express.static(webRoot));
    app.use("/assets", notFoundHandler);
    app.get("/{*page}", (req, res, next) => {
      if (!req.accepts("html")) {
        next();
        return;
      }
      res.vary("Accept");
      res.sendFile("index.html", { root: webRoot });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
