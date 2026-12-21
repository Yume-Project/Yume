import type { RequestHandler } from "express";
import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { resolveSessionUserId } from "../lib/session-store.js";

export const loadSession: RequestHandler = async (req, _res, next) => {
  if (
    req.method === "POST" &&
    (req.path === "/api/auth/login" || req.path === "/api/auth/logout")
  ) {
    next();
    return;
  }
  try {
    const sessionToken = req.cookies?.yume_session;

    if (!sessionToken || typeof sessionToken !== "string") {
      next();
      return;
    }

    const tokenHash = createHash("sha256").update(sessionToken).digest("hex");

    const userId = await resolveSessionUserId(tokenHash);
    if (userId !== null) {
      const user = await prisma.user.findUnique({
        where: { id: userId, status: "ACTIVE" },
        select: { id: true, role: true },
      });
      if (user) req.user = user;
    }

    next();
  } catch (error) {
    next(error);
  }
};
