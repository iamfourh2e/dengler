import { initializeApp, getApps, type FirebaseApp } from "firebase/app"
import {
  connectAuthEmulator,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth"

function resolveEmulatorUrl(raw: string | undefined): string {
  const trimmed = raw?.trim()
  if (!trimmed) return ""
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`
  if (typeof window === "undefined") return withScheme
  try {
    const u = new URL(withScheme)
    const isConfiguredLoopback =
      u.hostname === "localhost" || u.hostname === "127.0.0.1"
    const currentHost = window.location.hostname
    const isCurrentLoopback =
      currentHost === "localhost" || currentHost === "127.0.0.1"
    if (isConfiguredLoopback && currentHost && !isCurrentLoopback) {
      u.hostname = currentHost
      return u.toString().replace(/\/$/, "")
    }
  } catch {
    // keep normalized URL
  }
  return withScheme
}

const authEmulatorUrl = resolveEmulatorUrl(
  import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST as string | undefined
)

export const isFirebaseEmulatorEnabled = Boolean(authEmulatorUrl)

const projectId =
  (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() ||
  (isFirebaseEmulatorEnabled ? "dengler-fc2a8" : undefined)

const firebaseConfig = {
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() ||
    (isFirebaseEmulatorEnabled ? "demo-api-key" : undefined),
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ||
    (projectId ? `${projectId}.firebaseapp.com` : undefined),
  projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as
    string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as
    string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as
    string | undefined,
}

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
)

let app: FirebaseApp | null = null
let auth: Auth | null = null
let emulatorConnected = false
let activeRecaptcha: RecaptchaVerifier | null = null

function getFirebaseAuth(): Auth {
  if (!isFirebaseConfigured) {
    throw new Error("Firebase is not configured. Check web-admin/.env.local")
  }
  if (!app) {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)
  }
  if (!auth) {
    auth = getAuth(app)
    if (authEmulatorUrl && !emulatorConnected) {
      connectAuthEmulator(auth, authEmulatorUrl)
      emulatorConnected = true
    }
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
        "This sign-in method is disabled in Firebase. Enable Google & Phone in Firebase Console → Authentication → Sign-in method."
      )
    case "auth/account-exists-with-different-credential":
      return new Error(
        "An account already exists with the same email using a different sign-in provider."
      )
    case "auth/unauthorized-domain":
      return new Error(
        `Domain "${window.location.hostname}" is not authorized in Firebase Console → Authentication → Settings → Authorized domains.`
      )
    case "auth/popup-blocked":
      return new Error(
        "Browser blocked the sign-in popup. Please allow popups for this site and try again."
      )
    case "auth/popup-closed-by-user":
      return new Error("Sign-in popup was closed before completing sign-in.")
    case "auth/invalid-phone-number":
      return new Error(
        "Invalid phone number. Please enter a valid number (e.g. 012 345 678 or +855 12 345 678)."
      )
    case "auth/invalid-verification-code":
      return new Error(
        "Incorrect OTP verification code. Please check the SMS and try again."
      )
    case "auth/code-expired":
      return new Error(
        "Verification code expired. Please request a new OTP code."
      )
    case "auth/too-many-requests":
      return new Error(
        "Too many SMS requests. Please wait a few minutes and try again."
      )
    case "auth/quota-exceeded":
      return new Error(
        "SMS verification quota exceeded for today. Please use Google Sign-In instead."
      )
    default:
      return err instanceof Error ? err : new Error("Verification failed")
  }
}

/**
 * Normalizes Cambodian local numbers (e.g. 012 345 678 -> +85512345678)
 * while preserving international E.164 numbers starting with +.
 */
export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.replace(/[\s\-().]/g, "").trim()
  if (!cleaned) return ""
  if (cleaned.startsWith("+")) {
    return "+" + cleaned.slice(1).replace(/\D/g, "")
  }
  const digits = cleaned.replace(/\D/g, "")
  if (digits.startsWith("855")) {
    return `+${digits}`
  }
  if (digits.startsWith("0")) {
    return `+855${digits.slice(1)}`
  }
  return `+855${digits}`
}

export function clearPhoneRecaptcha(): void {
  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear()
    } catch {
      // ignore cleanup error
    }
    activeRecaptcha = null
  }
}

export type GoogleRedirectIntent = "login" | "link" | "explorer"

const REDIRECT_INTENT_KEY = "dengler_google_redirect_intent"

/**
 * Signs in with Google via popup first; if the browser blocks popups (common on mobile
 * Safari/Chrome or strict browsers), seamlessly falls back to full-page redirect and returns null.
 */
export async function signInWithGooglePopup(
  intent: GoogleRedirectIntent = "explorer"
): Promise<string | null> {
  const fbAuth = getFirebaseAuth()
  try {
    const cred = await signInWithPopup(fbAuth, googleProvider)
    return await cred.user.getIdToken()
  } catch (err) {
    const code = (err as { code?: string })?.code ?? ""
    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-this-environment" ||
      code === "auth/cancelled-popup-request"
    ) {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(REDIRECT_INTENT_KEY, intent)
      }
      await signInWithRedirect(fbAuth, googleProvider)
      return null
    }
    throw formatFirebaseError(err)
  }
}

/** Completes a Google Sign-In redirect flow on page return, if one was triggered. */
export async function consumeGoogleRedirectResult(): Promise<{
  idToken: string
  intent: GoogleRedirectIntent
} | null> {
  if (!isFirebaseConfigured) return null
  try {
    const fbAuth = getFirebaseAuth()
    const cred = await getRedirectResult(fbAuth)
    if (!cred?.user) return null
    const rawIntent =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem(REDIRECT_INTENT_KEY)
        : null
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(REDIRECT_INTENT_KEY)
    }
    const intent: GoogleRedirectIntent =
      rawIntent === "login" || rawIntent === "link" ? rawIntent : "explorer"
    const idToken = await cred.user.getIdToken()
    return { idToken, intent }
  } catch {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(REDIRECT_INTENT_KEY)
    }
    return null
  }
}

/** Sends a 6-digit SMS OTP code via Firebase Phone Auth and returns the ConfirmationResult. */
export async function sendPhoneOtp(
  rawPhone: string,
  recaptchaContainerId: string
): Promise<ConfirmationResult> {
  try {
    const e164 = normalizePhoneNumber(rawPhone)
    if (!/^\+\d{8,15}$/.test(e164)) {
      throw new Error(
        "Invalid phone number. Please enter a valid number (e.g. 012 345 678 or +855 12 345 678)."
      )
    }
    const fbAuth = getFirebaseAuth()
    clearPhoneRecaptcha()
    activeRecaptcha = new RecaptchaVerifier(fbAuth, recaptchaContainerId, {
      size: "invisible",
    })
    return await signInWithPhoneNumber(fbAuth, e164, activeRecaptcha)
  } catch (err) {
    clearPhoneRecaptcha()
    throw formatFirebaseError(err)
  }
}

/** Confirms the SMS OTP code and returns the verified Firebase ID token. */
export async function confirmPhoneOtp(
  confirmation: ConfirmationResult,
  code: string,
  displayName?: string
): Promise<string> {
  try {
    const trimmedCode = code.replace(/\s+/g, "").trim()
    if (!/^\d{6}$/.test(trimmedCode)) {
      throw new Error(
        "Please enter the 6-digit verification code sent to your phone."
      )
    }
    const cred = await confirmation.confirm(trimmedCode)
    const cleanName = displayName?.trim()
    if (cleanName && cred.user.displayName !== cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {})
    }
    const token = await cred.user.getIdToken(true)
    clearPhoneRecaptcha()
    return token
  } catch (err) {
    throw formatFirebaseError(err)
  }
}

export async function signOutFirebase(): Promise<void> {
  clearPhoneRecaptcha()
  if (!auth) return
  await signOut(auth)
}

export type { ConfirmationResult }
