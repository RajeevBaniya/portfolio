import { Router } from "express";
import { validateHandoff } from "../middleware/validate.js";
import { createHandoff } from "../controllers/handoff.js";

// Only sending a question is a normal request. Reading and replying happen in the live chat.
const router = Router();
router.post("/", validateHandoff, createHandoff);

export default router;
