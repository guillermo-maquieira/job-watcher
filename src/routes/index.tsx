import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Job Watcher — new job offers in Latin America and Spain" },
      { name: "description", content: "Browse new job offers from companies hiring in Latin America and Spain, read straight from their public job boards. No account needed." },
      { property: "og:title", content: "Job Watcher — new job offers in Latin America and Spain" },
      { property: "og:description", content: "Browse new job offers from companies hiring in Latin America and Spain, read straight from their public job boards. No account needed." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const STEPS = [
  { emoji: "🌎 🇪🇸", title: "LATAM and Spain", text: "Every offer listed is in Latin America or Spain. Look at the whole region, or at one country or city." },
  { emoji: "🏢", title: "Real companies", text: "Each company is on the list because its public job board was read and had openings there." },
  { emoji: "🔄", title: "Always fresh", text: "Job boards are re-read automatically every hour. No account, no sign-in: everything is open to everyone." },
];

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-6">
        <span className="font-display text-2xl text-foreground">Job Watcher</span>
        <nav className="flex gap-2" aria-label="Main">
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard">💼 Offers</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/companies">🏢 Companies</Link>
          </Button>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-6 pb-24 pt-12 sm:pt-20">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground"><span className="whitespace-nowrap"><span role="img" aria-label="Latin America">🌎</span> LATAM</span> · <span className="whitespace-nowrap"><span role="img" aria-label="Spain">🇪🇸</span> Spain</span> · open to everyone</p>
        <h1 className="mt-4 max-w-3xl font-display text-5xl leading-[1.05] text-foreground sm:text-7xl">
          See who is <span className="bg-highlight px-2 text-highlight-foreground">hiring</span> in <span className="whitespace-nowrap"><span role="img" aria-label="Latin America">🌎</span> LATAM</span> and <span className="whitespace-nowrap"><span role="img" aria-label="Spain">🇪🇸</span> Spain</span> right now.
        </h1>
        <p className="mt-6 max-w-xl text-lg text-muted-foreground">
          Job Watcher reads the public job boards of real companies and lists the offers located in Latin America or Spain, updated automatically. No account, no sign-in.
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link to="/dashboard">
              Get started <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>

        <ol className="mt-20 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="bg-card p-6">
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-muted-foreground">0{index + 1}</span>
                <span aria-hidden="true">{step.emoji}</span>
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
