import {
  grammarBulkDeleteSelectionSchema,
  grammarBulkDeleteApplySchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import {
  previewGrammarDeletion,
  applyGrammarDeletion,
} from "./grammar-bulk-delete.js";
import { Router } from "express";
import { requireRole } from "../../middleware/auth.js";
import {
  bulkUpdateGrammarJlptHandler,
  getAdminGrammarByIdHandler,
  deleteGrammarHandler,
  getAdminGrammarList,
  updateGrammarHandler,
} from "./grammar.controller.js";

const router = Router();

router.post("/bulk-delete/preview", requireRole("ADMIN"), async (req, res) => {
  const input = grammarBulkDeleteSelectionSchema.safeParse(req.body);
  if (!input.success)
    throw badRequest("Chọn từ 1 đến 20 mục ngữ pháp khác nhau.");
  res.json(await previewGrammarDeletion(req.user!.id, input.data.ids));
});
router.post("/bulk-delete/apply", requireRole("ADMIN"), async (req, res) => {
  const input = grammarBulkDeleteApplySchema.safeParse(req.body);
  if (!input.success) throw badRequest("Dữ liệu xác nhận xóa không hợp lệ.");
  res.json(
    await applyGrammarDeletion(req.user!.id, input.data.ids, input.data.token),
  );
});
router.get("/", requireRole("ADMIN"), getAdminGrammarList);
router.get("/:id", requireRole("ADMIN"), getAdminGrammarByIdHandler);
router.patch("/bulk-jlpt", requireRole("ADMIN"), bulkUpdateGrammarJlptHandler);
router.patch("/:id", requireRole("ADMIN"), updateGrammarHandler);
router.delete("/:id", requireRole("ADMIN"), deleteGrammarHandler);

export default router;
