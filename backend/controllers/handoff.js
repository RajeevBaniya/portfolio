import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { saveHandoff, findHandoff, addQuestion } from "../models/handoff.js";
import { sendQuestionAlert, sendMoreQuestionAlert } from "../services/email.js";
import { isHandoffId } from "../middleware/validate.js";

const MAX_MORE = 4;
const hashKey = (key) => createHash("sha256").update(key).digest();

export async function createHandoff(req, res) {
  const { name, email, question } = req.body;
  const id = randomUUID();
  const token = randomUUID();
  const key = randomBytes(32).toString("base64url");
  try {
    await saveHandoff(id, { name, email, question, token, keyHash: hashKey(key).toString("hex") });
    await sendQuestionAlert({ id, key, name, email, question });
    res.json({ id, token });
  } catch (error) {
    console.error(error.message);
    res.status(502).json({ error: "Something went wrong. Please try again later." });
  }
}

export async function addMoreQuestion(req, res) {
  const { token, question } = req.body;
  try {
    const found = await findForVisitor(req.params.id, token);
    if (!found) return res.status(404).json({ error: "Not found." });
    if (found.reply || found.chat || (found.more?.length ?? 0) >= MAX_MORE) {
      return res.status(409).json({ error: "This question can no longer be added to." });
    }
    const handoff = await addQuestion(req.params.id, question);
    if (!handoff) return res.status(404).json({ error: "Not found." });
    req.app.get("live")?.updateHandoff(req.params.id, handoff);
    await sendMoreQuestionAlert({ name: handoff.name, email: handoff.email, question }).catch((error) =>
      console.error(error.message),
    );
    res.json({ ok: true });
  } catch (error) {
    console.error(error.message);
    res.status(502).json({ error: "Something went wrong. Please try again later." });
  }
}

export const findForVisitor = async (id, token) => {
  if (!isHandoffId(id)) return null;
  const handoff = await findHandoff(id);
  return handoff && token === handoff.token ? handoff : null;
};

export const findForOwner = async (id, key) => {
  if (!isHandoffId(id) || typeof key !== "string") return null;
  const handoff = await findHandoff(id);
  return handoff && timingSafeEqual(hashKey(key), Buffer.from(handoff.keyHash, "hex")) ? handoff : null;
};
