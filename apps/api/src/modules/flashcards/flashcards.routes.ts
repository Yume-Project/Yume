import {
  sharedDeckDeleteSelectionSchema,
  sharedDeckDeleteApplySchema,
  sharedDeckDeleteCatalogSchema,
} from "@app/shared";
import { badRequest } from "../../errors.js";
import {
  previewSharedDeckDeletion,
  applySharedDeckDeletion,
} from "./shared-deck-bulk-delete.js";
import { listSharedDeckDeletionCatalog } from "./flashcards.service.js";
import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import {
  getFlashcardDeckForLearning,
  getFlashcardDeckDetail,
  getFlashcardDeckList,
  getSharedDeckQualityList,
  patchFlashcard,
  postFlashcard,
  postFlashcardDeck,
  removeFlashcard,
} from "./flashcards.controller.js";

const router = Router();

router.get(
  "/decks/bulk-delete/catalog",
  requireRole("ADMIN"),
  async (req, res) => {
    const input = sharedDeckDeleteCatalogSchema.safeParse(req.query);
    if (!input.success) throw badRequest("Bộ lọc không hợp lệ.");
    res.json(await listSharedDeckDeletionCatalog(input.data));
  },
);
router.post(
  "/decks/bulk-delete/preview",
  requireRole("ADMIN"),
  async (req, res) => {
    const input = sharedDeckDeleteSelectionSchema.safeParse(req.body);
    if (!input.success)
      throw badRequest("Chọn từ 1 đến 20 bộ dùng chung khác nhau.");
    res.json(await previewSharedDeckDeletion(req.user!.id, input.data.ids));
  },
);
router.post(
  "/decks/bulk-delete/apply",
  requireRole("ADMIN"),
  async (req, res) => {
    const input = sharedDeckDeleteApplySchema.safeParse(req.body);
    if (!input.success) throw badRequest("Dữ liệu xác nhận xóa không hợp lệ.");
    res.json(
      await applySharedDeckDeletion(
        req.user!.id,
        input.data.ids,
        input.data.token,
      ),
    );
  },
);
router.get("/decks", requireAuth, getFlashcardDeckList);
router.get("/decks/quality", requireRole("ADMIN"), getSharedDeckQualityList);
router.get(
  "/decks/:deckId/learning",
  requireAuth,
  requireRole("USER"),
  getFlashcardDeckForLearning,
);
router.get("/decks/:deckId", requireAuth, getFlashcardDeckDetail);
router.post("/decks", requireAuth, postFlashcardDeck);
router.post("/decks/:deckId/cards", requireAuth, postFlashcard);
router.patch("/decks/:deckId/cards/:cardId", requireAuth, patchFlashcard);
router.delete("/decks/:deckId/cards/:cardId", requireAuth, removeFlashcard);

export default router;
