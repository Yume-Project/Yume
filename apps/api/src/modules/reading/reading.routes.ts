import {
  readingBulkDeleteSelectionSchema,
  readingBulkDeleteApplySchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import {
  previewReadingDeletion,
  applyReadingDeletion,
} from "./reading-bulk-delete.js";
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
router.post("/bulk-delete/preview", requireRole("ADMIN"), async (req, res) => {
  const input = readingBulkDeleteSelectionSchema.safeParse(req.body);
  if (!input.success) throw badRequest("Chọn từ 1 đến 20 bài đọc khác nhau.");
  res.json(await previewReadingDeletion(req.user!.id, input.data.ids));
});
router.post("/bulk-delete/apply", requireRole("ADMIN"), async (req, res) => {
  const input = readingBulkDeleteApplySchema.safeParse(req.body);
  if (!input.success) throw badRequest("Dữ liệu xác nhận xóa không hợp lệ.");
  res.json(
    await applyReadingDeletion(req.user!.id, input.data.ids, input.data.token),
  );
});
router.get("/:id/edit", requireRole("ADMIN"), getReadingEdit);
router.post("/", requireRole("ADMIN"), postReading);
router.put("/:id", requireRole("ADMIN"), putReading);
router.delete("/:id", requireRole("ADMIN"), deleteReadingHandler);

export default router;
