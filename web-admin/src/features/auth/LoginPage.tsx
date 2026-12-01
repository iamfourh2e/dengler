import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Compass, Lock, UserPlus, Users } from "lucide-react"
import { api } from "@/api/client"
import { queryKeys } from "@/api/queries"
import { isFirebaseConfigured, signInWithFacebookPopup, signInWithGooglePopup } from "@/lib/firebase"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"

export function LoginPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [mode, setMode] = useState<"login" | "register">("login")
  const [displayName, setDisplayName] = useState("")
  const [email, setEmail] = useState(import.meta.env.DEV ? "admin@dengler.app" : "")
  const [password, setPassword] = useState(import.meta.env.DEV ? "Admin123!ChangeMe" : "")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [socialLoading, setSocialLoading] = useState<"google" | "facebook" | "guest" | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res =
        mode === "register"
          ? await api.register(email, password, displayName)
          : await api.login(email, password)
      qc.setQueryData(queryKeys.me, res.user)
      if (res.user.role === "USER_ROLE_ADMIN" || res.user.role === "USER_ROLE_APPROVER") {
        await navigate({ to: "/admin/approvals" })
      } else {
        await navigate({ to: "/" })
      }
    } catch (err) {
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setError(
        isNetwork
          ? "Cannot reach backend server (http://localhost:8080). Run `make mongo && make server` first."
          : err instanceof Error
            ? err.message
            : "Sign in failed"
      )
    } finally {
      setLoading(false)
    }
  }

  const handleSocialSignIn = async (provider: "google" | "facebook") => {
    setError(null)
    setSocialLoading(provider)
    try {
      const idToken =
        provider === "google"
          ? await signInWithGooglePopup()
          : await signInWithFacebookPopup()
      const res = await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
      if (res.user.role === "USER_ROLE_ADMIN" || res.user.role === "USER_ROLE_APPROVER") {
        await navigate({ to: "/admin/approvals" })
      } else {
        await navigate({ to: "/" })
      }
    } catch (err) {
      const providerName = provider === "google" ? "Google" : "Facebook"
      const isNetwork =
        err instanceof TypeError && err.message.toLowerCase().includes("fetch")
      setError(
        isNetwork
          ? "Cannot reach backend server (http://localhost:8080). Run `make mongo && make server` first."
          : err instanceof Error
            ? err.message
            : `${providerName} Sign-In failed`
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
          ? "Cannot reach backend server (http://localhost:8080). Run `make mongo && make server` first."
          : err instanceof Error
            ? err.message
            : "Guest sign-in failed"
      )
    } finally {
      setSocialLoading(null)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-sm">
            <Compass className="size-6" />
          </div>
          <CardTitle className="text-xl">Dengler Reviewer & Admin</CardTitle>
          <CardDescription>
            Sign in with your authorized <code>APPROVER</code> or <code>ADMIN</code> account to manage safety checkpoints.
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
                  setMode("login")
                }}
                className={`rounded-lg py-1.5 text-xs font-medium transition ${
                  mode === "login" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setMode("register")
                  if (email === "admin@dengler.app") {
                    setEmail("")
                    setPassword("")
                  }
                }}
                className={`rounded-lg py-1.5 text-xs font-medium transition ${
                  mode === "register" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Create Account
              </button>
            </div>
            {mode === "register" && (
              <div className="space-y-1.5">
                <Label htmlFor="display-name">Your Name</Label>
                <Input
                  id="display-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Sokha"
                />
              </div>
            )}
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
              Local seed accounts: <code>admin@dengler.app</code> (ADMIN) or <code>ranger@dengler.app</code> (APPROVER).
            </p>
          </CardContent>

          <CardFooter className="flex flex-col gap-2">
            <Button type="submit" className="w-full" disabled={loading || socialLoading !== null}>
              {mode === "register" ? <UserPlus className="mr-1.5 size-4" /> : <Lock className="mr-1.5 size-4" />}
              {loading
                ? "Please wait..."
                : mode === "register"
                  ? "Create Account"
                  : "Sign In"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={loading || socialLoading !== null}
              onClick={handleGuestSignIn}
            >
              <Users className="mr-1.5 size-4" />
              {socialLoading === "guest" ? "Entering as Guest..." : "Continue as Guest"}
            </Button>
            {isFirebaseConfigured && (
              <>
                <div className="my-1 flex w-full items-center gap-2 text-xs text-muted-foreground">
                  <Separator className="flex-1" />
                  <span>or</span>
                  <Separator className="flex-1" />
                </div>
                <div className="grid w-full grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loading || socialLoading !== null}
                    onClick={() => handleSocialSignIn("google")}
                  >
                    {socialLoading === "google" ? "Connecting..." : "Google"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loading || socialLoading !== null}
                    onClick={() => handleSocialSignIn("facebook")}
                  >
                    {socialLoading === "facebook" ? "Connecting..." : "Facebook"}
                  </Button>
                </div>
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
