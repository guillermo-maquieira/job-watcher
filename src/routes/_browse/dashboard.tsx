import { useInfiniteQuery, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { ExternalLink, Loader2, Radar, X } from "lucide-react";
import { toast } from "sonner";

import { PageError, PageHeader, PageNotFound } from "@/components/page-states";
import { SourceStatus } from "@/components/source-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { COUNTRIES, isCountry } from "@/lib/countries";
import { refreshOffers } from "@/lib/jobs.functions";
import { companiesQuery, jobCountsQuery, jobsQuery, MARKS, type JobFilters, type JobWithMark, type Mark } from "@/lib/queries";

const SINCE_OPTIONS = [
  { value: "latest", label: "Latest check" },
  { value: "1d", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];
const MARK_LABELS: Record<Mark, string> = { saved: "Saved", applied: "Applied", ignored: "Ignored" };
const FILTER_KEYS = ["company", "country", "mark", "location", "q", "since"] as const;

const TITLE = "Job offers in Argentina and Spain — Job Watcher";
const DESCRIPTION = "New job offers from companies hiring in Argentina and Spain, with filters by country, company, role, location and date.";

export const Route = createFileRoute("/_browse/dashboard")({
  validateSearch: (search: Record<string, unknown>): JobFilters => {
    const out: JobFilters = {};
    for (const key of FILTER_KEYS) {
      const value = search[key];
      if (typeof value === "string" && value.length > 0 && value.length <= 200) out[key] = value;
    }
    return out;
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(companiesQuery), context.queryClient.ensureQueryData(jobCountsQuery(context.user?.id ?? null))]),
  component: OffersPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

function OffersPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user } = Route.useRouteContext();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const { data: counts } = useSuspenseQuery(jobCountsQuery(userId));

  const filters: JobFilters = {};
  if (search.company && companies.some((company) => company.id === search.company)) filters.company = search.company;
  if (search.country && isCountry(search.country)) filters.country = search.country;
  if (userId && search.mark && (MARKS as readonly string[]).includes(search.mark)) filters.mark = search.mark;
  if (search.location) filters.location = search.location;
  if (search.q) filters.q = search.q;
  if (search.since && SINCE_OPTIONS.some((option) => option.value === search.since)) filters.since = search.since;
  const hasFilters = Object.keys(filters).length > 0;

  const jobs = useInfiniteQuery(jobsQuery(filters, counts.lastCheckAt, userId));
  const rows = jobs.data?.pages.flat() ?? [];

  function setFilter(key: keyof JobFilters, value: string | undefined) {
    void navigate({
      to: ".",
      replace: true,
      search: (prev) => {
        const next: JobFilters = { ...prev };
        delete next[key];
        if (value) next[key] = value;
        return next;
      },
    });
  }

  const refresh = useServerFn(refreshOffers);
  const runCheck = useMutation({
    mutationFn: () => refresh(),
    onSuccess: async (result) => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["jobs"] }), queryClient.invalidateQueries({ queryKey: ["companies"] })]);
      const manual = result.results.filter((item) => item.status !== "ok").length;
      if (result.results.length === 0) toast.warning("There are no companies to check yet.");
      else if (result.added > 0) toast.success(`${result.added} new ${result.added === 1 ? "offer" : "offers"} found.`);
      else toast.info(manual > 0 ? "No new offers. Some companies need attention." : "No new offers since last check.");
    },
    onError: () => toast.error("The check couldn't run. Try again."),
  });

  const setMark = useMutation({
    mutationFn: async (input: { jobId: string; mark: Mark | null }) => {
      if (!userId) throw new Error("Sign in to mark offers.");
      const { error } = input.mark
        ? await supabase.from("job_marks").upsert({ job_id: input.jobId, status: input.mark }, { onConflict: "user_id,job_id" })
        : await supabase.from("job_marks").delete().eq("job_id", input.jobId).eq("user_id", userId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["jobs"] }),
    onError: () => toast.error("Couldn't update the offer. Try again."),
  });

  const toggle = (key: keyof JobFilters, value: string) => () => setFilter(key, filters[key] === value ? undefined : value);
  const tiles: { label: string; value: number; active: boolean; onClick: () => void; highlight?: boolean }[] = [
    { label: "Found in latest check", value: counts.latest, active: filters.since === "latest", onClick: toggle("since", "latest"), highlight: true },
    ...COUNTRIES.map((country) => ({ label: country, value: counts[country], active: filters.country === country, onClick: toggle("country", country) })),
    ...(userId ? MARKS.map((mark) => ({ label: MARK_LABELS[mark], value: counts[mark], active: filters.mark === mark, onClick: toggle("mark", mark) })) : []),
  ];

  const result = runCheck.data;
  const sources = companies.filter((company) => company.last_check_status !== null);
  const okCount = sources.filter((company) => company.last_check_status === "ok").length;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Offers"
        description={
          counts.lastCheckAt
            ? `Job offers in Argentina and Spain. Last check ${formatDistanceToNow(new Date(counts.lastCheckAt), { addSuffix: true })}.`
            : "Job offers in Argentina and Spain. No check has run yet."
        }
      />

      <section aria-label="Check for new offers" className="rounded-lg border border-border bg-card p-4 sm:p-5">
        {!user ? (
          <p className="text-sm text-muted-foreground">
            Everything here is open to browse.{" "}
            <Link to="/auth" className="font-medium text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>{" "}
            to save offers, mark the ones you applied to, or check the companies for new offers.
          </p>
        ) : companies.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Start by{" "}
            <Link to="/companies" className="font-medium text-primary underline-offset-4 hover:underline">
              finding companies
            </Link>{" "}
            hiring in Argentina or Spain.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button size="lg" disabled={runCheck.isPending} onClick={() => runCheck.mutate()}>
              {runCheck.isPending ? <Loader2 className="animate-spin" /> : <Radar />}
              {runCheck.isPending ? "Checking companies…" : "Find jobs"}
            </Button>
            <p className="min-w-0 flex-1 basis-64 text-sm text-muted-foreground">
              Reads the job board of every company on the list and adds the new offers in Argentina and Spain for everyone.
            </p>
          </div>
        )}

        {result && (
          <p className="mt-4 text-sm text-foreground" role="status">
            <span className="font-semibold">{result.added}</span> new {result.added === 1 ? "offer" : "offers"} ·{" "}
            {result.results.filter((item) => item.status === "ok").length} of {result.results.length} companies checked
            {result.remaining > 0 && ` · ${result.remaining} more to go, press Find jobs again`}
          </p>
        )}
      </section>

      <section aria-labelledby="offers-heading" className="space-y-4">
        <h2 id="offers-heading" className="font-display text-2xl text-foreground">
          Offers
        </h2>

        <div className={`grid grid-cols-2 gap-3 ${userId ? "sm:grid-cols-3 lg:grid-cols-6" : "sm:grid-cols-3"}`}>
          {tiles.map((tile) => (
            <button
              key={tile.label}
              type="button"
              onClick={tile.onClick}
              aria-pressed={tile.active}
              className={`rounded-lg border p-3 text-left transition-colors ${
                tile.active ? "border-primary bg-accent" : tile.highlight && tile.value > 0 ? "border-highlight bg-highlight-soft hover:bg-highlight-soft/70" : "border-border bg-card hover:bg-muted"
              }`}
            >
              <span className="block font-mono text-3xl text-foreground" data-testid={`count-${tile.label}`}>
                {tile.value}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{tile.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect label="Country" value={filters.country} onChange={(value) => setFilter("country", value)} options={COUNTRIES.map((country) => ({ value: country, label: country }))} allLabel="Both countries" />
          <FilterSelect label="Company" value={filters.company} onChange={(value) => setFilter("company", value)} options={companies.map((company) => ({ value: company.id, label: company.name }))} allLabel="All companies" />
          <FilterSelect label="Found" value={filters.since} onChange={(value) => setFilter("since", value)} options={SINCE_OPTIONS} allLabel="Any time" />
          <TextFilter id="filter-q" label="Role" value={search.q} onChange={(value) => setFilter("q", value)} />
          <TextFilter id="filter-location" label="Location" value={search.location} onChange={(value) => setFilter("location", value)} />
          {hasFilters && (
            <Button variant="ghost" onClick={() => void navigate({ to: ".", replace: true, search: {} })}>
              <X /> Clear
            </Button>
          )}
        </div>

        {jobs.isPending ? (
          <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">Loading offers…</div>
        ) : jobs.isError ? (
          <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">Offers couldn't be loaded. Refresh to try again.</div>
        ) : rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
            {hasFilters ? "No offers match these filters." : "No offers yet."}
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {rows.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                fresh={counts.lastCheckAt !== null && job.first_seen_at >= counts.lastCheckAt}
                canMark={userId !== null}
                onMark={(mark) => setMark.mutate({ jobId: job.id, mark })}
              />
            ))}
          </ul>
        )}

        {jobs.hasNextPage && (
          <div className="text-center">
            <Button variant="outline" disabled={jobs.isFetchingNextPage} onClick={() => void jobs.fetchNextPage()}>
              {jobs.isFetchingNextPage ? "Loading…" : "Show more"}
            </Button>
          </div>
        )}
      </section>

      {sources.length > 0 && (
        <section aria-labelledby="sources-heading">
          <div className="mb-2 flex items-baseline justify-between gap-4">
            <h2 id="sources-heading" className="font-display text-2xl text-foreground">
              Company sources
            </h2>
            <p className="font-mono text-xs text-muted-foreground">
              {okCount} checked · {sources.length - okCount} need attention
            </p>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {sources.map((company) => {
              const manualLink = company.careers_url ?? (company.linkedin_url ? `${company.linkedin_url.replace(/\/+$/, "")}/jobs` : null);
              return (
                <li key={company.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm" data-testid="source-row">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      <span className="font-medium text-foreground">{company.name}</span>
                      <SourceStatus status={company.last_check_status} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {company.last_check_status === "ok"
                        ? `${company.last_check_source ?? "Source"} · ${company.last_check_matched ?? 0} of ${company.last_check_total ?? 0} listings in Argentina or Spain${company.last_check_message ? ` · ${company.last_check_message}` : ""}`
                        : company.last_check_message}
                    </p>
                  </div>
                  {company.last_check_status !== "ok" && manualLink && (
                    <Button asChild variant="outline" size="sm">
                      <a href={manualLink} target="_blank" rel="noreferrer">
                        Open manually <ExternalLink />
                      </a>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function FilterSelect(props: { label: string; value: string | undefined; onChange: (value: string | undefined) => void; options: { value: string; label: string }[]; allLabel: string }) {
  return (
    <div className="min-w-0 flex-1 basis-40">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">{props.label}</span>
      <Select value={props.value ?? "all"} onValueChange={(value) => props.onChange(value === "all" ? undefined : value)}>
        <SelectTrigger aria-label={props.label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{props.allLabel}</SelectItem>
          {props.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function TextFilter(props: { id: string; label: string; value: string | undefined; onChange: (value: string | undefined) => void }) {
  const [draft, setDraft] = useState(props.value ?? "");
  useEffect(() => setDraft(props.value ?? ""), [props.value]);
  const commit = () => props.onChange(draft.trim() || undefined);
  return (
    <form
      className="min-w-0 flex-1 basis-40"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        commit();
      }}
    >
      <label htmlFor={props.id} className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {props.label}
      </label>
      <Input id={props.id} placeholder="Type and press Enter" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={commit} maxLength={200} />
    </form>
  );
}

function JobRow({ job, fresh, canMark, onMark }: { job: JobWithMark; fresh: boolean; canMark: boolean; onMark: (mark: Mark | null) => void }) {
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-l-4 px-4 py-3 ${fresh ? "border-l-highlight bg-highlight-soft" : "border-l-transparent"} ${job.mark === "ignored" ? "opacity-60" : ""}`}
      data-testid="job-row"
      data-new={fresh}
      data-mark={job.mark ?? "none"}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {fresh && <span className="rounded bg-highlight px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-highlight-foreground">New</span>}
          {job.country && <span className="rounded border border-primary/30 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary">{job.country}</span>}
          <a href={job.url} target="_blank" rel="noreferrer" className="min-w-0 font-medium text-foreground underline-offset-4 hover:underline">
            {job.title} <ExternalLink className="mb-0.5 inline size-3 text-muted-foreground" />
          </a>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{job.company_name}</span>
          {job.location && ` · ${job.location}`}
        </p>
        <p className="mt-0.5 font-mono text-xs text-muted-foreground">
          {job.posted_at ? `Posted ${format(new Date(job.posted_at), "d MMM yyyy")}` : "Posted date unknown"} · Found {formatDistanceToNow(new Date(job.first_seen_at), { addSuffix: true })}
        </p>
      </div>
      {canMark && (
        <Select value={job.mark ?? "none"} onValueChange={(value) => onMark(value === "none" ? null : (value as Mark))}>
          <SelectTrigger className="w-32 shrink-0 bg-card" aria-label={`Mark ${job.title}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Not marked</SelectItem>
            {MARKS.map((mark) => (
              <SelectItem key={mark} value={mark}>
                {MARK_LABELS[mark]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </li>
  );
}
