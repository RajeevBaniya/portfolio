import { Router } from "express";
import { validateHandoff } from "../middleware/validate.js";
import { createHandoff } from "../controllers/handoff.js";

const router = Router();
router.post("/", validateHandoff, createHandoff);

export default router;
