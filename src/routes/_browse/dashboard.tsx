import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import { ExternalLink, X } from "lucide-react";

import { CountryFlag } from "@/components/country-flag";
import { PageError, PageHeader, PageNotFound } from "@/components/page-states";
import { SourceStatus } from "@/components/source-status";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COUNTRIES, COUNTRY_FLAGS, isCountry } from "@/lib/countries";
import { OTHER_ROLE, REMOTE_CITY, roleEmoji, ROLES } from "@/lib/job-matching";
import { companiesQuery, facetsQuery, jobsQuery, SINCE_DAYS, type Job, type JobFilters } from "@/lib/queries";

const SINCE_OPTIONS = [
  { value: "1d", label: "🆕 Last 24 hours" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];
const FILTER_KEYS = ["company", "country", "role", "city", "since"] as const;
const DAY_MS = 86_400_000;

const TITLE = "Job offers in Argentina and Spain — Job Watcher";
const DESCRIPTION = "New job offers from companies hiring in Argentina and Spain, updated automatically, with filters by country, company, role, city and date.";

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
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(companiesQuery), context.queryClient.ensureQueryData(facetsQuery)]),
  component: OffersPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

type Option = { value: string; label: string };

function OffersPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const { data: facets } = useSuspenseQuery(facetsQuery);

  const countryFilter = search.country && isCountry(search.country) ? search.country : undefined;

  // Pick-lists are filled from the offers that exist, biggest group first.
  const roleTotals = new Map<string, number>();
  const cityTotals = new Map<string, { offers: number; countries: Set<string> }>();
  for (const facet of facets) {
    if (facet.role) roleTotals.set(facet.role, (roleTotals.get(facet.role) ?? 0) + facet.offers);
    if (facet.city && (!countryFilter || facet.country === countryFilter)) {
      const entry = cityTotals.get(facet.city) ?? { offers: 0, countries: new Set<string>() };
      entry.offers += facet.offers;
      entry.countries.add(facet.country);
      cityTotals.set(facet.city, entry);
    }
  }
  const roleOptions: Option[] = [...ROLES, OTHER_ROLE].filter((group) => roleTotals.has(group.role)).map((group) => ({ value: group.role, label: `${group.emoji} ${group.role}` }));
  const cityOptions: Option[] = [...cityTotals.entries()]
    .sort((a, b) => b[1].offers - a[1].offers || a[0].localeCompare(b[0]))
    .map(([city, entry]) => ({
      value: city,
      label: city === REMOTE_CITY ? `🏠 ${city}` : `${COUNTRIES.filter((country) => entry.countries.has(country)).map((country) => COUNTRY_FLAGS[country]).join("")} ${city}`,
    }));

  const filters: JobFilters = {};
  if (search.company && companies.some((company) => company.id === search.company)) filters.company = search.company;
  if (countryFilter) filters.country = countryFilter;
  if (search.role && roleOptions.some((option) => option.value === search.role)) filters.role = search.role;
  if (search.city && cityOptions.some((option) => option.value === search.city)) filters.city = search.city;
  if (search.since && SINCE_DAYS[search.since]) filters.since = search.since;
  const hasFilters = Object.keys(filters).length > 0;

  const jobs = useInfiniteQuery(jobsQuery(filters));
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

  const toggle = (key: keyof JobFilters, value: string) => () => setFilter(key, filters[key] === value ? undefined : value);
  const total = (pick: (facet: (typeof facets)[number]) => number) => facets.reduce((sum, facet) => sum + pick(facet), 0);
  const tiles = [
    { key: "new", emoji: "🆕", name: "New in the last 24 hours", value: total((facet) => facet.fresh), active: filters.since === "1d", onClick: toggle("since", "1d"), highlight: true },
    ...COUNTRIES.map((country) => ({
      key: country,
      emoji: COUNTRY_FLAGS[country],
      name: country,
      value: total((facet) => (facet.country === country ? facet.offers : 0)),
      active: filters.country === country,
      onClick: toggle("country", country),
      highlight: false,
    })),
  ];

  const lastUpdate = companies.reduce<string | null>((latest, company) => (company.last_checked_at && (!latest || company.last_checked_at > latest) ? company.last_checked_at : latest), null);
  const sources = companies.filter((company) => company.last_check_status !== null && company.last_check_status !== "ok");
  const newSince = new Date(Date.now() - DAY_MS).toISOString();

  return (
    <div className="space-y-8">
      <PageHeader
        title="💼 Offers"
        description={`🔄 Updated automatically every hour.${lastUpdate ? ` Last update ${formatDistanceToNow(new Date(lastUpdate), { addSuffix: true })}.` : ""}`}
      />

      <section aria-label="Offers" className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={tile.onClick}
              aria-pressed={tile.active}
              aria-label={`${tile.name}: ${tile.value} offers`}
              title={tile.name}
              className={`rounded-lg border p-3 text-left transition-colors ${
                tile.active ? "border-primary bg-accent" : tile.highlight && tile.value > 0 ? "border-highlight bg-highlight-soft hover:bg-highlight-soft/70" : "border-border bg-card hover:bg-muted"
              }`}
            >
              <span className="block font-mono text-3xl text-foreground" data-testid={`count-${tile.key}`}>
                {tile.value}
              </span>
              <span className="mt-1 block text-xl leading-none">{tile.emoji}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect label="🌍 Country" name="Country" value={filters.country} onChange={(value) => setFilter("country", value)} options={COUNTRIES.map((country) => ({ value: country, label: COUNTRY_FLAGS[country] }))} allLabel="🇦🇷 🇪🇸" />
          <FilterSelect label="📍 City" name="City" value={filters.city} onChange={(value) => setFilter("city", value)} options={cityOptions} allLabel="All cities" />
          <FilterSelect label="🧑‍💻 Role" name="Role" value={filters.role} onChange={(value) => setFilter("role", value)} options={roleOptions} allLabel="All roles" />
          <FilterSelect label="🏢 Company" name="Company" value={filters.company} onChange={(value) => setFilter("company", value)} options={companies.map((company) => ({ value: company.id, label: company.name }))} allLabel="All companies" />
          <FilterSelect label="📅 Found" name="Found" value={filters.since} onChange={(value) => setFilter("since", value)} options={SINCE_OPTIONS} allLabel="Any time" />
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
            {hasFilters ? "🤷 No offers match these filters." : "No offers yet."}
          </div>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {rows.map((job) => (
              <JobRow key={job.id} job={job} fresh={job.first_seen_at >= newSince} />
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
          <h2 id="sources-heading" className="mb-2 font-display text-2xl text-foreground">
            ⚠️ Companies that couldn't be read
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {sources.map((company) => (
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

function FilterSelect(props: { label: string; name: string; value: string | undefined; onChange: (value: string | undefined) => void; options: Option[]; allLabel: string }) {
  return (
    <div className="min-w-0 flex-1 basis-40">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">{props.label}</span>
      <Select value={props.value ?? "all"} onValueChange={(value) => props.onChange(value === "all" ? undefined : value)}>
        <SelectTrigger aria-label={props.name}>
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

function JobRow({ job, fresh }: { job: Job; fresh: boolean }) {
  return (
    <li className={`border-l-4 px-4 py-3 ${fresh ? "border-l-highlight bg-highlight-soft" : "border-l-transparent"}`} data-testid="job-row" data-new={fresh}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {fresh && (
          <span role="img" aria-label="New" title="New in the last 24 hours">
            🆕
          </span>
        )}
        <CountryFlag country={job.country} />
        <a href={job.url} target="_blank" rel="noreferrer" className="min-w-0 font-medium text-foreground underline-offset-4 hover:underline">
          {job.title} <ExternalLink className="mb-0.5 inline size-3 text-muted-foreground" />
        </a>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        🏢 <span className="font-medium text-foreground">{job.company_name}</span>
        {job.location && ` · 📍 ${job.location}`}
        {job.role && ` · ${roleEmoji(job.role)} ${job.role}`}
      </p>
      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
        📅 {job.posted_at ? `Posted ${format(new Date(job.posted_at), "d MMM yyyy")}` : "Posted date unknown"} · Found {formatDistanceToNow(new Date(job.first_seen_at), { addSuffix: true })}
      </p>
    </li>
  );
}
