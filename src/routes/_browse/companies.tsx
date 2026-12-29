import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";

import { PageError, PageHeader, PageNotFound } from "@/components/page-states";
import { SourceStatus } from "@/components/source-status";
import { Button } from "@/components/ui/button";
import { companiesQuery, discoveryQuery } from "@/lib/queries";

export const Route = createFileRoute("/_browse/companies")({
  head: () => ({
    meta: [
      { title: "Companies — Job Watcher" },
      { name: "description", content: "Companies hiring in Latin America and Spain, each with its public job board." },
      { property: "og:title", content: "Companies — Job Watcher" },
      { property: "og:description", content: "Companies hiring in Latin America and Spain, each with its public job board." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(companiesQuery), context.queryClient.ensureQueryData(discoveryQuery)]),
  component: CompaniesPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

function CompaniesPage() {
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const { data: runs } = useSuspenseQuery(discoveryQuery);
  const paused = runs.find((run) => run.status === "paused");
  const unread = companies.filter((company) => company.last_check_status !== null && company.last_check_status !== "ok");

  return (
    <div>
      <PageHeader title="🏢 Companies" description={`${companies.length} companies hiring in 🌎 LATAM and 🇪🇸. Job boards are read around the clock, and more companies are looked for every day.`} />

      {paused && (
        <p className="mb-4 rounded-lg border border-warning/40 bg-card p-3 text-sm text-foreground" role="status">
          ⚠️ The daily search for new companies is paused. {paused.message}
        </p>
      )}

      {companies.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center">
          <h2 className="font-display text-2xl text-foreground">No companies yet</h2>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {companies.map((company) => (
            <li key={company.id} className="p-4" data-testid="company-row">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="min-w-0 truncate text-base font-semibold text-foreground">{company.name}</h2>
                <SourceStatus status={company.last_check_status} />
                {company.last_check_status === "ok" && (
                  <span className="font-mono text-xs text-muted-foreground">
                    💼 {company.last_check_matched ?? 0} {company.last_check_matched === 1 ? "offer" : "offers"}
                    {company.last_check_source ? ` · ${company.last_check_source}` : ""}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {company.careers_url ? (
                  <a href={company.careers_url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 text-primary underline-offset-4 hover:underline">
                    <span className="truncate">🔎 Job board</span> <ExternalLink className="size-3 shrink-0" />
                  </a>
                ) : (
                  <span className="text-warning">No job board link</span>
                )}
                {company.linkedin_url && (
                  <a href={company.linkedin_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                    LinkedIn <ExternalLink className="size-3 shrink-0" />
                  </a>
                )}
              </div>
              {company.last_check_message && company.last_check_status !== "ok" && <p className="mt-1.5 text-sm text-muted-foreground">{company.last_check_message}</p>}
            </li>
          ))}
        </ul>
      )}

      {unread.length > 0 && (
        <section aria-labelledby="sources-heading" className="mt-8">
          <h2 id="sources-heading" className="mb-2 font-display text-2xl text-foreground">
            ⚠️ Companies that couldn't be read
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {unread.map((company) => (
              <li key={company.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm" data-testid="source-row">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="font-medium text-foreground">{company.name}</span>
                    <SourceStatus status={company.last_check_status} />
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{company.last_check_message}</p>
                </div>
                {company.careers_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={company.careers_url} target="_blank" rel="noreferrer">
                      Open job board <ExternalLink />
                    </a>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
