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
import { runWatchCheck } from "@/lib/jobs.functions";
import { companiesQuery, jobCountsQuery, jobsQuery, JOB_STATUSES, watchesQuery, type Job, type JobFilters, type JobStatus } from "@/lib/queries";

const SINCE_OPTIONS = [
  { value: "latest", label: "Latest check" },
  { value: "1d", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];
const STATUS_LABELS: Record<JobStatus, string> = { new: "New", saved: "Saved", applied: "Applied", ignored: "Ignored" };

export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (search: Record<string, unknown>): JobFilters => {
    const out: JobFilters = {};
    const read = (key: string) => {
      const value = search[key];
      return typeof value === "string" && value.length > 0 && value.length <= 200 ? value : undefined;
    };
    const company = read("company");
    const status = read("status");
    const location = read("location");
    const since = read("since");
    if (company) out.company = company;
    if (status) out.status = status;
    if (location) out.location = location;
    if (since) out.since = since;
    return out;
  },
  head: () => ({
    meta: [
      { title: "Dashboard — Job Watcher" },
      { name: "description", content: "New job offers found for your watches, with filters by company, location, status and date." },
      { property: "og:title", content: "Dashboard — Job Watcher" },
      { property: "og:description", content: "New job offers found for your watches, with filters by company, location, status and date." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(companiesQuery),
      context.queryClient.ensureQueryData(watchesQuery),
      context.queryClient.ensureQueryData(jobCountsQuery),
    ]),
  component: DashboardPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

function DashboardPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const { data: watches } = useSuspenseQuery(watchesQuery);
  const { data: counts } = useSuspenseQuery(jobCountsQuery);

  const filters: JobFilters = {};
  if (search.company && companies.some((company) => company.id === search.company)) filters.company = search.company;
  if (search.status && (JOB_STATUSES as readonly string[]).includes(search.status)) filters.status = search.status;
  if (search.location) filters.location = search.location;
  if (search.since && SINCE_OPTIONS.some((option) => option.value === search.since)) filters.since = search.since;
  const hasFilters = Object.keys(filters).length > 0;

  const jobs = useInfiniteQuery(jobsQuery(filters, counts.lastCheckAt));
  const rows = jobs.data?.pages.flat() ?? [];

  const [watchId, setWatchId] = useState<string | undefined>(watches[0]?.id);
  const activeWatch = watches.find((watch) => watch.id === watchId) ?? watches[0];
  const [locationDraft, setLocationDraft] = useState(filters.location ?? "");
  useEffect(() => setLocationDraft(search.location ?? ""), [search.location]);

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

  const check = useServerFn(runWatchCheck);
  const runCheck = useMutation({
    mutationFn: (id: string) => check({ data: { watchId: id } }),
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["jobs"] }),
        queryClient.invalidateQueries({ queryKey: ["companies"] }),
        queryClient.invalidateQueries({ queryKey: ["watches"] }),
      ]);
      const manual = result.results.filter((item) => item.status !== "ok").length;
      if (result.results.length === 0) toast.warning("This watch has no companies to check.");
      else if (result.added > 0) toast.success(`${result.added} new ${result.added === 1 ? "offer" : "offers"} found.`);
      else toast.info(manual > 0 ? "No new offers. Some companies need attention." : "No new offers since last check.");
    },
    onError: () => toast.error("The check couldn't run. Try again."),
  });

  const setStatus = useMutation({
    mutationFn: async (input: { id: string; status: JobStatus }) => {
      const { error } = await supabase.from("jobs").update({ status: input.status }).eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["jobs"] }),
    onError: () => toast.error("Couldn't update the offer. Try again."),
  });

  const tiles: { label: string; value: number; active: boolean; onClick: () => void; highlight?: boolean }[] = [
    { label: "Found in latest check", value: counts.latest, active: filters.since === "latest", onClick: () => setFilter("since", filters.since === "latest" ? undefined : "latest"), highlight: true },
    ...JOB_STATUSES.map((status) => ({
      label: STATUS_LABELS[status],
      value: counts[status],
      active: filters.status === status,
      onClick: () => setFilter("status", filters.status === status ? undefined : status),
    })),
  ];

  const result = runCheck.data;
  const sources = companies.filter((company) => company.last_check_status !== null);
  const okCount = sources.filter((company) => company.last_check_status === "ok").length;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description={
          counts.lastCheckAt
            ? `Last check ${formatDistanceToNow(new Date(counts.lastCheckAt), { addSuffix: true })}.`
            : "Run your first check to see offers here."
        }
      />

      <section aria-label="Find jobs" className="rounded-lg border border-border bg-card p-4 sm:p-5">
        {companies.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Start by{" "}
            <Link to="/companies" className="font-medium text-primary underline-offset-4 hover:underline">
              adding a company
            </Link>{" "}
            you want to follow.
          </p>
        ) : watches.length === 0 || !activeWatch ? (
          <p className="text-sm text-muted-foreground">
            Next,{" "}
            <Link to="/watches" className="font-medium text-primary underline-offset-4 hover:underline">
              create a watch
            </Link>{" "}
            with your location and roles.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-64">
              <label htmlFor="watch-select" className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Watch
              </label>
              <Select value={activeWatch.id} onValueChange={setWatchId}>
                <SelectTrigger id="watch-select" aria-label="Watch">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {watches.map((watch) => (
                    <SelectItem key={watch.id} value={watch.id}>
                      {watch.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button size="lg" disabled={runCheck.isPending} onClick={() => runCheck.mutate(activeWatch.id)}>
              {runCheck.isPending ? <Loader2 className="animate-spin" /> : <Radar />}
              {runCheck.isPending ? "Checking companies…" : "Find jobs"}
            </Button>
          </div>
        )}

        {result && (
          <p className="mt-4 text-sm text-foreground" role="status">
            <span className="font-semibold">{result.added}</span> new {result.added === 1 ? "offer" : "offers"} ·{" "}
            {result.results.filter((item) => item.status === "ok").length} of {result.results.length} companies checked
            {result.skipped > 0 && ` · ${result.skipped} skipped (40 companies per check)`}
          </p>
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
                        ? `${company.last_check_source ?? "Source"} · ${company.last_check_matched ?? 0} of ${company.last_check_total ?? 0} listings matched${company.last_check_message ? ` · ${company.last_check_message}` : ""}`
                        : company.last_check_message}
                    </p>
                  </div>
                  {company.last_check_status !== "ok" &&
                    (manualLink ? (
                      <Button asChild variant="outline" size="sm">
                        <a href={manualLink} target="_blank" rel="noreferrer">
                          Open manually <ExternalLink />
                        </a>
                      </Button>
                    ) : (
                      <Button asChild variant="outline" size="sm">
                        <Link to="/companies">Add a link</Link>
                      </Button>
                    ))}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="offers-heading" className="space-y-4">
        <h2 id="offers-heading" className="font-display text-2xl text-foreground">
          Offers
        </h2>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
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
          <FilterSelect label="Company" value={filters.company} onChange={(value) => setFilter("company", value)} options={companies.map((company) => ({ value: company.id, label: company.name }))} allLabel="All companies" />
          <FilterSelect label="Status" value={filters.status} onChange={(value) => setFilter("status", value)} options={JOB_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }))} allLabel="Any status" />
          <FilterSelect label="Found" value={filters.since} onChange={(value) => setFilter("since", value)} options={SINCE_OPTIONS} allLabel="Any time" />
          <form
            className="min-w-0 flex-1 basis-48"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              setFilter("location", locationDraft.trim() || undefined);
            }}
          >
            <label htmlFor="filter-location" className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Location
            </label>
            <Input
              id="filter-location"
              placeholder="Type and press Enter"
              value={locationDraft}
              onChange={(event) => setLocationDraft(event.target.value)}
              onBlur={() => setFilter("location", locationDraft.trim() || undefined)}
              maxLength={200}
            />
          </form>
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
            {hasFilters ? "No offers match these filters." : "No offers yet. Pick a watch and press Find jobs."}
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {rows.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                fresh={counts.lastCheckAt !== null && job.first_seen_at >= counts.lastCheckAt}
                onStatus={(status) => setStatus.mutate({ id: job.id, status })}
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

function JobRow({ job, fresh, onStatus }: { job: Job; fresh: boolean; onStatus: (status: JobStatus) => void }) {
  const isNew = job.status === "new";
  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-l-4 px-4 py-3 ${isNew ? "border-l-highlight bg-highlight-soft" : "border-l-transparent"} ${job.status === "ignored" ? "opacity-60" : ""}`}
      data-testid="job-row"
      data-status={job.status}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {isNew && <span className="rounded bg-highlight px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-highlight-foreground">New</span>}
          {fresh && <span className="rounded border border-primary/30 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary">Latest check</span>}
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
      <Select value={job.status} onValueChange={(value) => onStatus(value as JobStatus)}>
        <SelectTrigger className="w-28 shrink-0 bg-card" aria-label={`Status of ${job.title}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {JOB_STATUSES.map((status) => (
            <SelectItem key={status} value={status}>
              {STATUS_LABELS[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </li>
  );
}
