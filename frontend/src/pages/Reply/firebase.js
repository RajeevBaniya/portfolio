// Google sign-in for the reply page only; main.jsx loads that page lazily, so visitors never get Firebase.
// These values identify the Firebase project and are public by design. The backend decides who gets in.
import { initializeApp } from "firebase/app";
import {
  initializeAuth,
  browserSessionPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
} from "firebase/auth";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
};

// null when a value is missing, so the page can say so instead of crashing.
export const auth = Object.values(config).every(Boolean)
  ? initializeAuth(initializeApp(config), {
      persistence: browserSessionPersistence, // signed out when the tab closes
      popupRedirectResolver: browserPopupRedirectResolver,
    })
  : null;

const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: "select_account" });

export const signInWithGoogle = () => signInWithPopup(auth, google);
