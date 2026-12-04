import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import {
  bulkUpdateReadingJlptHandler,
  getAdminReadingPassageList,
  getReadingPassageList,
  getReadingPassageDetail,
  getReadingQuestions,
  getReadingEdit,
  submitReading,
  postReading,
  putReading,
  deleteReadingHandler,
  getReadingResultHandler,
} from "./reading.controller.js";

const router = Router();

// --- Public & Auth routes ---
router.get("/", getReadingPassageList);
router.get("/admin-list", requireRole("ADMIN"), getAdminReadingPassageList);
router.patch("/bulk-jlpt", requireRole("ADMIN"), bulkUpdateReadingJlptHandler);
router.get("/:id", getReadingPassageDetail);
router.get("/:id/questions", getReadingQuestions);
router.post("/submit", requireAuth, submitReading);
router.get("/results/:id", requireAuth, getReadingResultHandler);

// --- Admin routes ---
router.get("/:id/edit", requireRole("ADMIN"), getReadingEdit);
router.post("/", requireRole("ADMIN"), postReading);
router.put("/:id", requireRole("ADMIN"), putReading);
router.delete("/:id", requireRole("ADMIN"), deleteReadingHandler);

export default router;
