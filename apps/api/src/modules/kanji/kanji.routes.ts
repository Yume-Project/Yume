import {
  kanjiBulkDeleteSelectionSchema,
  kanjiBulkDeleteApplySchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import {
  previewKanjiDeletion,
  applyKanjiDeletion,
} from "./kanji-bulk-delete.js";
import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import {
  bulkUpdateKanjiMetadataHandler,
  createKanjiHandler,
  getAdminKanjiList,
  deleteKanjiHandler,
  getKanjiByIdHandler,
  getKanjiList,
  updateKanjiHandler,
} from "./kanji.controller.js";

const router = Router();

// Reading kanji is public (guests included). Every write route must be
// guarded with requireRole("ADMIN").
router.post("/bulk-delete/preview", requireRole("ADMIN"), async (req, res) => {
  const input = kanjiBulkDeleteSelectionSchema.safeParse(req.body);
  if (!input.success) throw badRequest("Chọn từ 1 đến 20 chữ Kanji khác nhau.");
  res.json(await previewKanjiDeletion(req.user!.id, input.data.ids));
});
router.post("/bulk-delete/apply", requireRole("ADMIN"), async (req, res) => {
  const input = kanjiBulkDeleteApplySchema.safeParse(req.body);
  if (!input.success) throw badRequest("Dữ liệu xác nhận xóa không hợp lệ.");
  res.json(
    await applyKanjiDeletion(req.user!.id, input.data.ids, input.data.token),
  );
});
router.get("/", getKanjiList);
router.get("/admin-list", requireRole("ADMIN"), getAdminKanjiList);
router.patch(
  "/bulk-metadata",
  requireRole("ADMIN"),
  bulkUpdateKanjiMetadataHandler,
);
router.get("/:id", getKanjiByIdHandler);
router.post("/", requireRole("ADMIN"), createKanjiHandler);
router.put("/:id", requireRole("ADMIN"), updateKanjiHandler);
router.delete("/:id", requireRole("ADMIN"), deleteKanjiHandler);

export default router;
