import { initializeApp, getApps, type FirebaseApp } from "firebase/app"
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, type Auth } from "firebase/auth"

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined,
}

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)

let app: FirebaseApp | null = null
let auth: Auth | null = null

function getFirebaseAuth(): Auth {
  if (!isFirebaseConfigured) {
    throw new Error("Firebase is not configured. Check web-admin/.env.local")
  }
  if (!app) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)
  }
  if (!auth) {
    auth = getAuth(app)
  }
  return auth
}

const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: "select_account" })

function formatFirebaseError(err: unknown): Error {
  const code = (err as { code?: string })?.code ?? ""
  switch (code) {
    case "auth/operation-not-allowed":
      return new Error(
        "Google Sign-In is disabled in Firebase. Enable it in Firebase Console → Authentication → Sign-in method → Google."
      )
    case "auth/unauthorized-domain":
      return new Error(
        `Domain "${window.location.hostname}" is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`
      )
    case "auth/popup-blocked":
      return new Error("Browser blocked the Google Sign-In popup. Please allow popups for this site and try again.")
    case "auth/popup-closed-by-user":
      return new Error("Google Sign-In popup was closed before completing sign-in.")
    default:
      return err instanceof Error ? err : new Error("Google Sign-In failed")
  }
}

/** Opens Firebase Google Sign-In popup and returns the verified Firebase ID token. */
export async function signInWithGooglePopup(): Promise<string> {
  try {
    const fbAuth = getFirebaseAuth()
    const cred = await signInWithPopup(fbAuth, googleProvider)
    return await cred.user.getIdToken()
  } catch (err) {
    throw formatFirebaseError(err)
  }
}

export async function signOutFirebase(): Promise<void> {
  if (!auth) return
  await signOut(auth)
}
