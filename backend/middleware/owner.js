// Only the owner, signed in with Google through Firebase, may read and answer questions.
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

let auth;
// Signature, project and expiry are checked against Google's public keys; no service account key.
export const verifyFirebaseToken = (token) => {
  auth ??= getAuth(initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }));
  return auth.verifyIdToken(token);
};

// Returns { claims } for the owner, otherwise { status, reason }.
export async function checkOwner(token, verifyToken) {
  const refuse = (status, reason) => ({ status, reason });
  const owner = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  // In emulator mode firebase-admin accepts unsigned tokens.
  if (!owner || !process.env.FIREBASE_PROJECT_ID || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return refuse(403, "server login settings");
  }
  if (typeof token !== "string" || !token) return refuse(401, "no login");
  let claims;
  try {
    claims = await verifyToken(token);
  } catch (error) {
    return refuse(401, error.code ?? "login not verified");
  }
  if (claims.firebase?.sign_in_provider !== "google.com") return refuse(403, "not a Google login");
  if (claims.email_verified !== true) return refuse(403, "email not verified");
  if (claims.email?.toLowerCase() !== owner) return refuse(403, "other account");
  return { claims };
}

// One line per join attempt and per first reply: time, question and outcome.
// Never keys, tokens or visitor details. The id comes from the browser, so it is cleaned.
export const audit = (action, id, outcome) =>
  console.log(`${new Date().toISOString()} ${action} ${String(id).replace(/[^0-9a-f-]/gi, "").slice(0, 36)} ${outcome}`);
