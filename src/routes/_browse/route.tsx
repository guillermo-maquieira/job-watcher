import { createFileRoute, Link, Outlet } from "@tanstack/react-router";

// Public area: anyone can browse companies and offers, and there is no sign-in.
// The pages read through the browser Cloud client, so this subtree renders client-side.
export const Route = createFileRoute("/_browse")({
  ssr: false,
  component: AppLayout,
});

const NAV = [
  { to: "/dashboard", label: "Offers", emoji: "💼" },
  { to: "/companies", label: "Companies", emoji: "🏢" },
] as const;

function AppLayout() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" className="font-display text-2xl text-foreground">
            Job Watcher
          </Link>
          <nav className="flex gap-1" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                activeProps={{ className: "bg-accent text-accent-foreground font-medium" }}
              >
                <span aria-hidden="true">{item.emoji}</span> {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
