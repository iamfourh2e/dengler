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
import { t, useLocale } from "@/lib/i18n"

export function LoginPage() {
  const { locale } = useLocale()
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
          ? t(locale, "networkErrorApi", { api: API_BASE })
          : err instanceof Error
            ? err.message
            : t(locale, "signInFailed")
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
      const conf = await sendPhoneOtp(
        normalized,
        "login-phone-recaptcha",
        locale
      )
      setPhoneConfirm(conf)
      setOtpSentTo(normalized)
      setOtp("")
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "sendOtpFailed"))
    } finally {
      setSocialLoading(null)
    }
  }

  const handleVerifyOtp = async () => {
    if (!phoneConfirm) return
    setError(null)
    setSocialLoading("phone")
    try {
      const idToken = await confirmPhoneOtp(
        phoneConfirm,
        otp,
        displayName,
        locale
      )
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
      setError(
        err instanceof Error ? err.message : t(locale, "phoneVerifyFailed")
      )
    } finally {
      setSocialLoading(null)
    }
  }

  const handleGoogleSignIn = async () => {
    setError(null)
    setSocialLoading("google")
    try {
      const idToken = await signInWithGooglePopup("login", locale)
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
          ? t(locale, "networkErrorApi", { api: API_BASE })
          : err instanceof Error
            ? err.message
            : t(locale, "googleSignInFailed")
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
          ? t(locale, "networkErrorApi", { api: API_BASE })
          : err instanceof Error
            ? err.message
            : t(locale, "guestSignInFailed")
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
          <CardTitle className="text-xl">{t(locale, "loginTitle")}</CardTitle>
          <CardDescription>{t(locale, "loginDesc")}</CardDescription>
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
                {t(locale, "signIn")}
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
                {t(locale, "createAccount")}
              </button>
            </div>
            {mode === "register" ? (
              <div className="space-y-3">
                <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                  {t(locale, "newAccountNote")}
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
                    ? t(locale, "connectingGoogle")
                    : t(locale, "verifyWithGoogle")}
                </Button>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>{t(locale, "or")}</span>
                  <Separator className="flex-1" />
                </div>
                {!phoneConfirm ? (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5">
                      <Label htmlFor="display-name">
                        {t(locale, "yourName")}
                      </Label>
                      <Input
                        id="display-name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={t(locale, "yourNamePlaceholder")}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-phone">
                        {t(locale, "phoneNumber")}
                      </Label>
                      <Input
                        id="reg-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t(locale, "phonePlaceholder")}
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
                        ? t(locale, "sendingOtp")
                        : t(locale, "sendOtp")}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-muted-foreground">
                      {t(locale, "otpSentToLabel")}{" "}
                      <span className="font-semibold text-foreground">
                        {otpSentTo}
                      </span>
                    </p>
                    <div className="space-y-1.5">
                      <Label htmlFor="reg-otp">{t(locale, "otpCode")}</Label>
                      <Input
                        id="reg-otp"
                        inputMode="numeric"
                        maxLength={6}
                        value={otp}
                        onChange={(e) =>
                          setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder={t(locale, "otpCodePlaceholder")}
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
                        ? t(locale, "verifying")
                        : t(locale, "verifyAndCreate")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs"
                      onClick={resetPhoneState}
                    >
                      {t(locale, "changePhone")}
                    </Button>
                  </div>
                )}
                <div id="login-phone-recaptcha" />
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="email">{t(locale, "email")}</Label>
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
                  <Label htmlFor="password">{t(locale, "password")}</Label>
                  <Input
                    id="password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <p className="rounded-2xl bg-muted/60 p-3 text-xs text-muted-foreground">
                  {t(locale, "localSeedAccounts")}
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
                {loading ? t(locale, "pleaseWait") : t(locale, "signIn")}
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
                ? t(locale, "enteringAsGuest")
                : t(locale, "continueAsGuest")}
            </Button>
            {mode === "login" && isFirebaseConfigured && (
              <>
                <div className="my-1 flex w-full items-center gap-2 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>{t(locale, "or")}</span>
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
                    ? t(locale, "connectingGoogle")
                    : t(locale, "continueWithGoogle")}
                </Button>
              </>
            )}
            <Link to="/" className="w-full">
              <Button type="button" variant="ghost" className="w-full">
                {t(locale, "backToPublicMap")}
              </Button>
            </Link>
          </CardFooter>
        </form>
      </Card>
    </div>
  )
}
