import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Lock, Phone, ShieldCheck, Users } from "lucide-react"
import { API_BASE, api } from "@/api/client"
import { queryKeys } from "@/api/queries"
import {
  clearPhoneRecaptcha,
  confirmPhoneOtp,
  isFirebaseConfigured,
  normalizePhoneNumber,
  sendPhoneOtp,
  signInWithGooglePopup,
  type ConfirmationResult,
} from "@/lib/firebase"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"

export function LoginPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [mode, setMode] = useState<"login" | "register">("login")
  const [displayName, setDisplayName] = useState("")
  const [email, setEmail] = useState(
    import.meta.env.DEV ? "admin@dengler.app" : ""
  )
  const [password, setPassword] = useState(
    import.meta.env.DEV ? "Admin123!ChangeMe" : ""
  )
  const [phone, setPhone] = useState("")
  const [otp, setOtp] = useState("")
  const [phoneConfirm, setPhoneConfirm] = useState<ConfirmationResult | null>(
    null
  )
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [socialLoading, setSocialLoading] = useState<
    "google" | "phone" | "guest" | null
  >(null)

  const resetPhoneState = () => {
    clearPhoneRecaptcha()
    setPhoneConfirm(null)
    setOtpSentTo(null)
    setOtp("")
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (mode === "register") return
    setError(null)
    setLoading(true)
    try {
      const res = await api.login(email, password)
      qc.setQueryData(queryKeys.me, res.user)
      if (
        res.user.role === "USER_ROLE_ADMIN" ||
        res.user.role === "USER_ROLE_APPROVER"
      ) {
        await navigate({ to: "/admin/approvals" })
      } else {
        await navigate({ to: "/" })
      }
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setError(
        isNetwork
          ? `Cannot reach backend server (${API_BASE}). Please verify the API is running and CORS allows this site.`
          : err instanceof Error
            ? err.message
            : "Sign in failed"
      )
    } finally {
      setLoading(false)
    }
  }

  const handleSendOtp = async () => {
    setError(null)
    setSocialLoading("phone")
    try {
      const normalized = normalizePhoneNumber(phone)
      const conf = await sendPhoneOtp(normalized, "login-phone-recaptcha")
      setPhoneConfirm(conf)
      setOtpSentTo(normalized)
      setOtp("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send SMS OTP")
    } finally {
      setSocialLoading(null)
    }
  }

  const handleVerifyOtp = async () => {
    if (!phoneConfirm) return
    setError(null)
    setSocialLoading("phone")
    try {
      const idToken = await confirmPhoneOtp(phoneConfirm, otp, displayName)
      const res = await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
      resetPhoneState()
      if (
        res.user.role === "USER_ROLE_ADMIN" ||
        res.user.role === "USER_ROLE_APPROVER"
      ) {
        await navigate({ to: "/admin/approvals" })
      } else {
        await navigate({ to: "/" })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Phone verification failed")
    } finally {
      setSocialLoading(null)
    }
  }

  const handleGoogleSignIn = async () => {
    setError(null)
    setSocialLoading("google")
    try {
      const idToken = await signInWithGooglePopup("login")
      if (!idToken) return // Redirect flow started smoothly
      const res = await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
      if (
        res.user.role === "USER_ROLE_ADMIN" ||
        res.user.role === "USER_ROLE_APPROVER"
      ) {
        await navigate({ to: "/admin/approvals" })
      } else {
        await navigate({ to: "/" })
      }
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setError(
        isNetwork
          ? `Cannot reach backend server (${API_BASE}). Please verify the API is running and CORS allows this site.`
          : err instanceof Error
            ? err.message
            : "Google Sign-In failed"
      )
    } finally {
      setSocialLoading(null)
    }
  }

  const handleGuestSignIn = async () => {
    setError(null)
    setSocialLoading("guest")
    try {
      const res = await api.guestSignIn(displayName.trim() || undefined)
      qc.setQueryData(queryKeys.me, res.user)
      await navigate({ to: "/" })
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setError(
        isNetwork
          ? `Cannot reach backend server (${API_BASE}). Please verify the API is running and CORS allows this site.`
          : err instanceof Error
            ? err.message
            : "Guest sign-in failed"
      )
    } finally {
      setSocialLoading(null)
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/30 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="space-y-2 text-center">
          <img
            src="/icons/icon-192.png"
            alt="Dengler"
            className="mx-auto size-14 rounded-2xl shadow-md"
          />
          <CardTitle className="text-xl">Dengler Reviewer & Admin</CardTitle>
          <CardDescription>
            Sign in with your authorized <code>APPROVER</code> or{" "}
            <code>ADMIN</code> account to manage safety checkpoints.
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4">
            {error && (
              <Alert variant="destructive" className="rounded-2xl">
                <AlertDescription className="text-xs">{error}</AlertDescription>
              </Alert>
            )}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  resetPhoneState()
                  setMode("login")
                }}
                className={`rounded-lg py-1.5 text-xs font-medium transition ${
                  mode === "login"
                    ? "bg-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  resetPhoneState()
                  setMode("register")
                }}
                className={`rounded-lg py-1.5 text-xs font-medium transition ${
                  mode === "register"
                    ? "bg-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Create Account
              </button>
            </div>
            {mode === "register" ? (
              <div className="space-y-3">
                <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                  New accounts must be verified with a Google account or
                  personal phone number (SMS OTP).
                </p>
                <Button
                  type="button"
                  className="w-full"
                  disabled={
                    loading || socialLoading !== null || !isFirebaseConfigured
                  }
                  onClick={handleGoogleSignIn}
                >
                  <ShieldCheck className="mr-1.5 size-4" />
                  {socialLoading === "google"
                    ? "Connecting to Google..."
                    : "Verify with Google Account"}
                </Button>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>or</span>
                  <Separator className="flex-1" />
                </div>
                {!phoneConfirm ? (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5">
                      <Label htmlFor="display-name">Your Name</Label>
                      <Input
                        id="display-name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Sokha"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone">Personal Phone Number</Label>
                      <Input
                        id="reg-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="012 345 678 or +855 12 345 678"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      disabled={
                        loading ||
                        socialLoading !== null ||
                        !isFirebaseConfigured ||
                        !phone.trim()
                      }
                      onClick={handleSendOtp}
                    >
                      <Phone className="mr-1.5 size-4" />
                      {socialLoading === "phone"
                        ? "Sending OTP..."
                        : "Send SMS OTP Code"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-muted-foreground">
                      SMS code sent to{" "}
                      <span className="font-semibold text-foreground">
                        {otpSentTo}
                      </span>
                    </p>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-otp">6-Digit OTP Code</Label>
                      <Input
                        id="reg-otp"
                        inputMode="numeric"
                        maxLength={6}
                        value={otp}
                        onChange={(e) =>
                          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="Enter 6-digit code"
                      />
                    </div>
                    <Button
                      type="button"
                      className="w-full"
                      disabled={
                        loading || socialLoading !== null || otp.length < 6
                      }
                      onClick={handleVerifyOtp}
                    >
                      <ShieldCheck className="mr-1.5 size-4" />
                      {socialLoading === "phone"
                        ? "Verifying..."
                        : "Verify & Create Account"}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs"
                      onClick={resetPhoneState}
                    >
                      Change phone number
                    </Button>
                  </div>
                )}
                <div id="login-phone-recaptcha" />
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@dengler.app"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <p className="rounded-2xl bg-muted/60 p-3 text-xs text-muted-foreground">
                  Local seed accounts: <code>admin@dengler.app</code> (ADMIN) or{" "}
                  <code>ranger@dengler.app</code> (APPROVER).
                </p>
              </>
            )}
          </CardContent>

          <CardFooter className="flex flex-col gap-2">
            {mode === "login" && (
              <Button
                type="submit"
                className="w-full"
                disabled={loading || socialLoading !== null}
              >
                <Lock className="mr-1.5 size-4" />
                {loading ? "Please wait..." : "Sign In"}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={loading || socialLoading !== null}
              onClick={handleGuestSignIn}
            >
              <Users className="mr-1.5 size-4" />
              {socialLoading === "guest"
                ? "Entering as Guest..."
                : "Continue as Guest"}
            </Button>
            {mode === "login" && isFirebaseConfigured && (
              <>
                <div className="my-1 flex w-full items-center gap-2 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>or</span>
                  <Separator className="flex-1" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={loading || socialLoading !== null}
                  onClick={handleGoogleSignIn}
                >
                  {socialLoading === "google"
                    ? "Connecting to Google..."
                    : "Continue with Google"}
                </Button>
              </>
            )}
            <Link to="/" className="w-full">
              <Button type="button" variant="ghost" className="w-full">
                Back to Public Map
              </Button>
            </Link>
          </CardFooter>
        </form>
      </Card>
    </div>
  )
}
