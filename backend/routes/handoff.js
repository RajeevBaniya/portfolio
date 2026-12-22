import { Router } from "express";
import { validateHandoff, validateQuestion } from "../middleware/validate.js";
import { createHandoff, addMoreQuestion } from "../controllers/handoff.js";

const router = Router();
router.post("/", validateHandoff, createHandoff);
router.post("/:id/question", validateQuestion, addMoreQuestion);

export default router;
