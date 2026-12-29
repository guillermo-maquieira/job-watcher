import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import { ExternalLink, X } from "lucide-react";

import { CountryFlag } from "@/components/country-flag";
import { PageError, PageHeader, PageNotFound } from "@/components/page-states";
import { SourceStatus } from "@/components/source-status";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cityIsIn, countriesForDisplay, flagOf, isCountry, LATAM } from "@/lib/countries";
import { CONTRACTS, contractEmoji, OTHER_ROLE, REMOTE_CITY, roleEmoji, ROLES } from "@/lib/job-matching";
import { companiesQuery, companyOptionsQuery, placeCountsQuery, jobsQuery, SINCE_DAYS, type Job, type JobFilters } from "@/lib/queries";

const SINCE_OPTIONS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];
const FILTER_KEYS = ["company", "country", "role", "city", "contract", "since"] as const;
const DAY_MS = 86_400_000;

const TITLE = "Job offers in Latin America and Spain — Job Watcher";
const DESCRIPTION = "New job offers from companies hiring in Latin America and Spain, updated automatically, with filters by country, company, role, city, contract and date.";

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
  loaderDeps: ({ search }) => ({ country: search.country ?? "", city: search.city ?? "" }),
  loader: ({ context, deps }) => Promise.all([context.queryClient.ensureQueryData(companiesQuery), context.queryClient.ensureQueryData(placeCountsQuery), context.queryClient.ensureQueryData(companyOptionsQuery(deps))]),
  component: OffersPage,
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
});

/** `name` is read out when the label is only a flag. */
type Option = { value: string; label: string; name?: string };

function OffersPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: companies } = useSuspenseQuery(companiesQuery);
  const { data: counts } = useSuspenseQuery(placeCountsQuery);

  // Pick-lists are filled from the offers that exist, biggest group first.
  const countryCounts = counts.filter((row) => row.kind === "country" && isCountry(row.value));
  const regionTotal = counts.find((row) => row.kind === "region")?.offers ?? 0;
  const countryPicks = [
    ...(regionTotal > 0 ? [{ value: LATAM, offers: regionTotal }] : []),
    ...countryCounts.filter((row) => row.value === "Spain"),
    ...countryCounts.filter((row) => row.value !== "Spain"),
  ];
  const countryFilter = countryPicks.find((pick) => pick.value === search.country)?.value;

  const cityTotals = new Map<string, { offers: number; countries: string[] }>();
  for (const row of counts) {
    if (row.kind !== "city" || !row.country) continue;
    if (row.value !== REMOTE_CITY && !cityIsIn(row.value, row.country)) continue;
    if (countryFilter === LATAM ? row.country === "Spain" : countryFilter && row.country !== countryFilter) continue;
    const entry = cityTotals.get(row.value) ?? { offers: 0, countries: [] };
    entry.offers += row.offers;
    entry.countries.push(row.country);
    cityTotals.set(row.value, entry);
  }
  const roles = new Set(counts.filter((row) => row.kind === "role").map((row) => row.value));
  const roleOptions: Option[] = [...ROLES, OTHER_ROLE].filter((group) => roles.has(group.role)).map((group) => ({ value: group.role, label: `${group.emoji} ${group.role}` }));
  const contractTypes = new Set(counts.filter((row) => row.kind === "contract").map((row) => row.value));
  const contractOptions: Option[] = CONTRACTS.filter((group) => contractTypes.has(group.type)).map((group) => ({ value: group.type, label: `${group.emoji} ${group.type}` }));
  const cityOptions: Option[] = [...cityTotals.entries()]
    .sort((a, b) => b[1].offers - a[1].offers || a[0].localeCompare(b[0]))
    .map(([city, entry]) => ({ value: city, label: city === REMOTE_CITY ? `🏠 ${city}` : `${entry.countries.map((country) => flagOf(country) ?? "").join("")} ${city}` }));
  const selectedCity = search.city && cityOptions.some((option) => option.value === search.city) ? search.city : undefined;
  const { data: companyIds } = useSuspenseQuery(companyOptionsQuery({ country: countryFilter ?? "", city: selectedCity ?? "" }));
  const companyById = new Map(companies.map((company) => [company.id, company]));
  const companyOptions: Option[] = companyIds.flatMap((id) => {
    const company = companyById.get(id);
    return company ? [{ value: company.id, label: company.name }] : [];
  });

  const filters: JobFilters = {};
  if (search.company && companyOptions.some((option) => option.value === search.company)) filters.company = search.company;
  if (countryFilter) filters.country = countryFilter;
  if (search.role && roleOptions.some((option) => option.value === search.role)) filters.role = search.role;
  if (selectedCity) filters.city = selectedCity;
  if (search.contract && contractOptions.some((option) => option.value === search.contract)) filters.contract = search.contract;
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
        if (key === "country" || key === "city") {
          // A company that exists in the old place may not exist in the new one.
          delete next.company;
          if (key === "country") delete next.city;
        }
        if (value) next[key] = value;
        return next;
      },
    });
  }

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
        <div className="flex flex-wrap gap-2" role="group" aria-label="Offers per country">
          {countryPicks.map((pick) => (
            <button
              key={pick.value}
              type="button"
              onClick={() => setFilter("country", filters.country === pick.value ? undefined : pick.value)}
              aria-pressed={filters.country === pick.value}
              aria-label={`${pick.value}: ${pick.offers} offers`}
              title={pick.value}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 transition-colors ${filters.country === pick.value ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted"}`}
            >
              <span className="text-xl leading-none">{flagOf(pick.value)}</span>
              {pick.value === LATAM && <span className="text-sm font-medium text-foreground">{LATAM}</span>}
              <span className="font-mono text-base text-foreground">{pick.offers}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect label="🌍 Country" name="Country" value={filters.country} onChange={(value) => setFilter("country", value)} options={countryPicks.map((pick) => ({ value: pick.value, label: `${flagOf(pick.value) ?? ""} ${pick.value}`, name: pick.value }))} allLabel="🌍 All" />
          <FilterSelect label="📍 City" name="City" value={filters.city} onChange={(value) => setFilter("city", value)} options={cityOptions} allLabel="All cities" />
          <FilterSelect label="🧑‍💻 Role" name="Role" value={filters.role} onChange={(value) => setFilter("role", value)} options={roleOptions} allLabel="All roles" />
          <FilterSelect label="📄 Contract" name="Contract" value={filters.contract} onChange={(value) => setFilter("contract", value)} options={contractOptions} allLabel="All contracts" />
          <FilterSelect label="🏢 Company" name="Company" value={filters.company} onChange={(value) => setFilter("company", value)} options={companyOptions} allLabel="All companies" />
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
              <JobRow key={job.id} job={job} fresh={job.first_seen_at >= newSince} selectedCountry={filters.country} />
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
            <SelectItem key={option.value} value={option.value} title={option.name}>
              {option.name ? (
                <span role="img" aria-label={option.name}>
                  {option.label}
                </span>
              ) : (
                option.label
              )}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function JobRow({ job, fresh, selectedCountry }: { job: Job; fresh: boolean; selectedCountry: string | undefined }) {
  return (
    <li className={`border-l-4 px-4 py-3 ${fresh ? "border-l-highlight bg-highlight-soft" : "border-l-transparent"}`} data-testid="job-row" data-new={fresh} data-first-seen={job.first_seen_at} data-posted-at={job.posted_at ?? ""}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {fresh && (
          <span role="img" aria-label="New" title="New in the last 24 hours">
            🆕
          </span>
        )}
        {countriesForDisplay(job.countries, selectedCountry).map((country) => (
          <CountryFlag key={country} country={country} />
        ))}
        <a href={job.url} target="_blank" rel="noreferrer" className="min-w-0 font-medium text-foreground underline-offset-4 hover:underline">
          {job.title} <ExternalLink className="mb-0.5 inline size-3 text-muted-foreground" />
        </a>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        🏢 <span className="font-medium text-foreground">{job.company_name}</span>
        {job.location && ` · 📍 ${job.location}`}
        {job.role && ` · ${roleEmoji(job.role)} ${job.role}`}
        {job.employment_type && ` · ${contractEmoji(job.employment_type)} ${job.employment_type}`}
      </p>
      <p className="mt-0.5 font-mono text-xs text-muted-foreground">
        📅 {job.posted_at ? `Posted ${format(new Date(job.posted_at), "d MMM yyyy")}` : "Posted date unknown"} · Found {formatDistanceToNow(new Date(job.first_seen_at), { addSuffix: true })}
      </p>
    </li>
  );
}
