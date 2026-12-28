import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Job Watcher" },
      { name: "description", content: "Sign in to Job Watcher to track new job offers from your companies." },
      { property: "og:title", content: "Sign in — Job Watcher" },
      { property: "og:description", content: "Sign in to Job Watcher to track new job offers from your companies." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

const emailSchema = z.string().trim().email("Enter a valid email address.").max(255);
const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(72);

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) return void toast.error(parsedEmail.error.issues[0]?.message ?? "Check your email.");
    if (mode !== "forgot") {
      const parsedPassword = passwordSchema.safeParse(password);
      if (!parsedPassword.success) return void toast.error(parsedPassword.error.issues[0]?.message ?? "Check your password.");
    }

    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: parsedEmail.data, password });
        if (error) return void toast.error(error.message);
        await navigate({ to: "/dashboard", replace: true });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: parsedEmail.data,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) return void toast.error(error.message);
        if (data.session) await navigate({ to: "/dashboard", replace: true });
        else setSent("We sent a confirmation link to your inbox. Open it to finish creating your account, then sign in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(parsedEmail.data, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) return void toast.error(error.message);
        setSent("If an account exists for that address, a link to set a new password is on its way.");
      }
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Mode, string> = { signin: "Welcome back", signup: "Create your account", forgot: "Reset your password" };
  const actions: Record<Mode, string> = { signin: "Sign in", signup: "Create account", forgot: "Send reset link" };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <Link to="/" className="font-display text-3xl text-foreground">
          Job Watcher
        </Link>

        <div className="mt-8 rounded-lg border border-border bg-card p-6">
          {sent ? (
            <div>
              <MailCheck className="size-6 text-primary" />
              <h1 className="mt-3 font-display text-2xl text-foreground">Check your email</h1>
              <p className="mt-2 text-sm text-muted-foreground">{sent}</p>
              <Button
                variant="outline"
                className="mt-6 w-full"
                onClick={() => {
                  setSent(null);
                  setMode("signin");
                }}
              >
                Back to sign in
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <h1 className="font-display text-2xl text-foreground">{titles[mode]}</h1>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              {mode !== "forgot" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    {mode === "signin" && (
                      <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setMode("forgot")}>
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Please wait…" : actions[mode]}
              </Button>
            </form>
          )}
        </div>

        {!sent && (
          <p className="mt-4 text-center text-sm text-muted-foreground">
            {mode === "signin" ? "New here? " : "Already have an account? "}
            <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
              {mode === "signin" ? "Create an account" : "Sign in"}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
