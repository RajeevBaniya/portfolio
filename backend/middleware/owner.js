import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

let auth;
export const verifyFirebaseToken = (token) => {
  auth ??= getAuth(initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }));
  return auth.verifyIdToken(token);
};

export async function checkOwner(token, verifyToken) {
  const refuse = (status, reason) => ({ status, reason });
  const owner = process.env.ADMIN_EMAIL?.trim().toLowerCase();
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

export const audit = (action, id, outcome) =>
  console.log(`${new Date().toISOString()} ${action} ${String(id).replace(/[^0-9a-f-]/gi, "").slice(0, 36)} ${outcome}`);
