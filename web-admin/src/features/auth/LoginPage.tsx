import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { Compass, Lock } from "lucide-react"
import { api } from "@/api/client"
import { queryKeys } from "@/api/queries"
import { isFirebaseConfigured, signInWithGooglePopup } from "@/lib/firebase"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"

export function LoginPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [email, setEmail] = useState("admin@dengler.app")
  const [password, setPassword] = useState("Admin123!ChangeMe")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const res = await api.login(email, password)
      qc.setQueryData(queryKeys.me, res.user)
      await navigate({ to: "/admin/approvals" })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed")
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError(null)
    setGoogleLoading(true)
    try {
      const idToken = await signInWithGooglePopup()
      const res = await api.googleSignIn(idToken)
      qc.setQueryData(queryKeys.me, res.user)
      if (res.user.role === "USER_ROLE_ADMIN" || res.user.role === "USER_ROLE_APPROVER") {
        await navigate({ to: "/admin/approvals" })
      } else {
        await navigate({ to: "/" })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed")
    } finally {
      setGoogleLoading(false)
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
            <Button type="submit" className="w-full" disabled={loading || googleLoading}>
              <Lock className="mr-1.5 size-4" />
              {loading ? "Signing in..." : "Sign In"}
            </Button>
            {isFirebaseConfigured && (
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
                  disabled={loading || googleLoading}
                  onClick={handleGoogleSignIn}
                >
                  {googleLoading ? "Connecting Google..." : "Continue with Google"}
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
