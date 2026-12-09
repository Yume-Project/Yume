import {
  wordBulkDeleteSelectionSchema,
  wordBulkDeleteApplySchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import { previewWordDeletion, applyWordDeletion } from "./word-bulk-delete.js";
import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import {
  bulkUpdateWordJlptHandler,
  getWordByIdHandler,
  getWordEditHandler,
  getWordQualityList,
  getWordList,
  postWord,
  putWord,
  deleteWordHandler,
} from "./words.controller.js";

const router = Router();

// Public routes
router.get("/", getWordList);
router.get("/quality", requireRole("ADMIN"), getWordQualityList);
router.get("/:id", getWordByIdHandler);
router.get("/:id/edit", requireRole("ADMIN"), getWordEditHandler);

// Admin routes
router.post("/bulk-delete/preview", requireRole("ADMIN"), async (req, res) => {
  const input = wordBulkDeleteSelectionSchema.safeParse(req.body);
  if (!input.success) throw badRequest("Chọn từ 1 đến 20 từ vựng khác nhau.");
  res.json(await previewWordDeletion(req.user!.id, input.data.ids));
});
router.post("/bulk-delete/apply", requireRole("ADMIN"), async (req, res) => {
  const input = wordBulkDeleteApplySchema.safeParse(req.body);
  if (!input.success) throw badRequest("Dữ liệu xác nhận xóa không hợp lệ.");
  res.json(
    await applyWordDeletion(req.user!.id, input.data.ids, input.data.token),
  );
});
router.post("/", requireRole("ADMIN"), postWord);
router.patch("/bulk-jlpt", requireRole("ADMIN"), bulkUpdateWordJlptHandler);
router.put("/:id", requireRole("ADMIN"), putWord);
router.delete("/:id", requireRole("ADMIN"), deleteWordHandler);

export default router;
