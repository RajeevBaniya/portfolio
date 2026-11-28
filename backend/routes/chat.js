import { Router } from "express";
import { validateChat } from "../middleware/validate.js";
import { chat } from "../controllers/chat.js";

const router = Router();
router.post("/", validateChat, chat);

export default router;
