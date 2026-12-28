import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set a new password — Job Watcher" },
      { name: "description", content: "Choose a new password for your Job Watcher account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Set a new password — Job Watcher" },
      { property: "og:description", content: "Choose a new password for your Job Watcher account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fromLink = window.location.hash.includes("type=recovery");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (fromLink && session)) setReady(true);
    });
    void supabase.auth.getSession().then(({ data: current }) => {
      setReady((value) => value ?? (current.session !== null && fromLink ? true : fromLink ? null : false));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) return void toast.error("Use at least 8 characters.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success("Password updated.");
    await navigate({ to: "/dashboard", replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <Link to="/" className="font-display text-3xl text-foreground">
          Job Watcher
        </Link>
        <div className="mt-8 rounded-lg border border-border bg-card p-6">
          {ready === false ? (
            <div>
              <h1 className="font-display text-2xl text-foreground">This link has expired</h1>
              <p className="mt-2 text-sm text-muted-foreground">Ask for a new password link from the sign-in page.</p>
              <Button asChild variant="outline" className="mt-6 w-full">
                <Link to="/auth">Back to sign in</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <h1 className="font-display text-2xl text-foreground">Set a new password</h1>
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <Button type="submit" className="w-full" disabled={busy || ready !== true}>
                {busy ? "Saving…" : ready === true ? "Save password" : "Checking link…"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
