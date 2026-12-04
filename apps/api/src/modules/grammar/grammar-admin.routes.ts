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

router.get("/", requireRole("ADMIN"), getAdminGrammarList);
router.get("/:id", requireRole("ADMIN"), getAdminGrammarByIdHandler);
router.patch("/bulk-jlpt", requireRole("ADMIN"), bulkUpdateGrammarJlptHandler);
router.patch("/:id", requireRole("ADMIN"), updateGrammarHandler);
router.delete("/:id", requireRole("ADMIN"), deleteGrammarHandler);

export default router;
