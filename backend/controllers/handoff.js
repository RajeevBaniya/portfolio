import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { saveHandoff, findHandoff } from "../models/handoff.js";
import { sendQuestionAlert } from "../services/email.js";
import { isHandoffId } from "../middleware/validate.js";

// Only the key's hash is stored, so what is in the database cannot rebuild the emailed link.
const hashKey = (key) => createHash("sha256").update(key).digest();

export async function createHandoff(req, res) {
  const { name, email, question } = req.body;
  const id = randomUUID();
  const token = randomUUID();
  const key = randomBytes(32).toString("base64url"); // only ever in the owner's email
  try {
    await saveHandoff(id, { name, email, question, token, keyHash: hashKey(key).toString("hex") });
    await sendQuestionAlert({ id, key, name, email, question });
    res.json({ id, token });
  } catch (error) {
    console.error(error.message);
    res.status(502).json({ error: "Something went wrong. Please try again later." });
  }
}

// The live chat uses these. A wrong secret gets the same answer as an unknown or expired question.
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
