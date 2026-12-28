import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { LogIn, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

// Public area: anyone can browse companies and offers. Signing in only adds saving,
// marking and refreshing. The session lives in the browser, so this subtree renders client-side.
export const Route = createFileRoute("/_browse")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    return { user: user ? { id: user.id, email: user.email ?? "" } : null };
  },
  component: AppLayout,
});

const NAV = [
  { to: "/dashboard", label: "Offers" },
  { to: "/companies", label: "Companies" },
] as const;

function AppLayout() {
  const { user } = Route.useRouteContext();

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" className="font-display text-2xl text-foreground">
            Job Watcher
          </Link>
          <nav className="order-3 flex w-full gap-1 sm:order-none sm:w-auto" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                activeProps={{ className: "bg-accent text-accent-foreground font-medium" }}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-3">
            {user ? (
              <>
                <span className="hidden truncate text-sm text-muted-foreground md:inline">{user.email}</span>
                {/* The root auth listener refreshes the page state after sign-out. */}
                <Button variant="outline" size="sm" onClick={() => void supabase.auth.signOut()}>
                  <LogOut className="size-4" /> Sign out
                </Button>
              </>
            ) : (
              <Button asChild variant="outline" size="sm">
                <Link to="/auth">
                  <LogIn className="size-4" /> Sign in
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
