import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { forbidden } from "../errors.js";

export function requireTrustedOrigin(webOrigin?: string): RequestHandler {
  return (req, _res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("Origin");
    const expected = webOrigin ?? `${req.protocol}://${req.get("host")}`;
    if (
      (origin && origin !== expected) ||
      req.get("Sec-Fetch-Site") === "cross-site"
    ) {
      return next(forbidden("Nguồn yêu cầu không hợp lệ."));
    }
    // Non-browser clients without Origin/Fetch Metadata continue to use the
    // existing authentication checks. Browsers cannot forge either header.
    next();
  };
}

const createLimit = (limit: number, windowMs: number) =>
  rateLimit({
    limit,
    windowMs,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Quá nhiều yêu cầu. Vui lòng thử lại sau.",
      },
    },
  });

export function createAuthRateLimits(): RequestHandler {
  // Per-instance, per-IP limits. Use a shared store before scaling instances.
  const login = createLimit(20, 15 * 60_000);
  const register = createLimit(5, 60 * 60_000);
  const verification = createLimit(10, 60 * 60_000);
  const password = createLimit(10, 15 * 60_000);
  return (req, res, next) => {
    if (req.method === "POST") {
      if (req.path === "/api/auth/login") return login(req, res, next);
      if (req.path === "/api/auth/register") return register(req, res, next);
      if (req.path === "/api/auth/verification/request")
        return verification(req, res, next);
    }
    if (req.method === "PATCH" && req.path === "/api/users/me/password")
      return password(req, res, next);
    next();
  };
}
