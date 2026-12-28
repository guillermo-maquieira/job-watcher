import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Building2, MapPin, Radar } from "lucide-react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Job Watcher — new offers from the companies you care about" },
      { name: "description", content: "Pick a location and a role, list the companies you follow, and see every new job offer they publish." },
      { property: "og:title", content: "Job Watcher — new offers from the companies you care about" },
      { property: "og:description", content: "Pick a location and a role, list the companies you follow, and see every new job offer they publish." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const STEPS = [
  { icon: Building2, title: "List your companies", text: "Add each company with its careers page or job board link." },
  { icon: MapPin, title: "Set a watch", text: "Choose a city, a country or remote, and the roles you want." },
  { icon: Radar, title: "Find jobs", text: "One click checks every company and flags what's new since last time." },
];

function Index() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSignedIn(data.session !== null));
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="font-display text-2xl text-foreground">Job Watcher</span>
        <Button asChild variant="outline" size="sm">
          {signedIn ? <Link to="/dashboard">Open dashboard</Link> : <Link to="/auth">Sign in</Link>}
        </Button>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-24 pt-12 sm:pt-20">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Your shortlist, checked on demand</p>
        <h1 className="mt-4 max-w-3xl font-display text-5xl leading-[1.05] text-foreground sm:text-7xl">
          Know the moment a company you like starts <span className="bg-highlight px-2 text-highlight-foreground">hiring</span> near you.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          Job Watcher reads the public job boards of the companies you follow and shows you only the offers that match your location and role.
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link to={signedIn ? "/dashboard" : "/auth"}>
              {signedIn ? "Open dashboard" : "Get started"} <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>

        <ol className="mt-20 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="bg-card p-6">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-muted-foreground">0{index + 1}</span>
                <step.icon className="size-4 text-primary" />
              </div>
              <h2 className="mt-4 font-display text-2xl text-foreground">{step.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
