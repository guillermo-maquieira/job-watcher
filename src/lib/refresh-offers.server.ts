// The automatic update: reads the job boards of the companies checked longest ago and saves
// their offers located in Latin America or Spain. Called only by the scheduled route.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifyCandidates } from "./company-discovery.server";
import { COUNTRIES } from "./countries";
import { contractOf, dedupeJobs, normalizeJobUrl, placesOf, roleOf, titleKey, type RawJob } from "./job-matching";
import { detectSource } from "./job-source-detect";
import { fetchCompanyJobs, type SourceResult } from "./job-sources.server";

export type RefreshSummary = { checkedAt: string; checked: number; ok: number; added: number; companiesAdded: number };

const CANDIDATES_PER_RUN = 4;

/** New offers saved per company and check; the rest are picked up by the next check. */
const MAX_NEW_PER_COMPANY = 600;
const WORKDAY_CONCURRENCY = 5;
const CONCURRENCY = 3;

type CompanyRow = { id: string; user_id: string; name: string; careers_url: string | null };
type SavedJob = { id: string; url: string; title: string; location: string; role: string | null; countries: string[]; cities: string[]; employment_type: string | null };

async function readSavedJobs(companyId: string): Promise<SavedJob[]> {
  const saved: SavedJob[] = [];
  for (let page = 0; page < 10; page++) {
    const { data, error } = await supabaseAdmin
      .from("jobs")
      .select("id, url, title, location, role, countries, cities, employment_type")
      .eq("company_id", companyId)
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error("Couldn't read saved jobs.");
    saved.push(...data);
    if (data.length < 1000) break;
  }
  return saved;
}

/** The columns the filters use. `country` and `city` are the older single-value twins. */
function filterColumns(job: { title: string; location: string; employmentType?: string | null }) {
  const { countries, cities } = placesOf(job);
  return { role: roleOf(job.title), countries, cities, country: countries[0] ?? null, city: cities[0] ?? null, employment_type: contractOf(job) };
}

/** Keeps filter columns current and fills in contract details when a later board read provides them. */
async function regroupSavedJobs(saved: SavedJob[], companyName: string, found: RawJob[]): Promise<void> {
  const sourceContracts = new Map<string, NonNullable<ReturnType<typeof contractOf>>>();
  for (const item of found) {
    const contract = contractOf(item);
    if (!contract) continue;
    sourceContracts.set(normalizeJobUrl(item.url), contract);
    sourceContracts.set(titleKey(companyName, item.title, item.location), contract);
  }

  const groups = new Map<string, { columns: ReturnType<typeof filterColumns>; ids: string[] }>();
  for (const job of saved) {
    const sourceContract = sourceContracts.get(normalizeJobUrl(job.url)) ?? sourceContracts.get(titleKey(companyName, job.title, job.location));
    const columns = filterColumns({ title: job.title, location: job.location, employmentType: sourceContract ?? job.employment_type });
    const key = JSON.stringify([columns.role, columns.countries, columns.cities, columns.employment_type]);
    if (key === JSON.stringify([job.role, job.countries, job.cities, job.employment_type])) continue;
    const group = groups.get(key) ?? { columns, ids: [] };
    group.ids.push(job.id);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    for (let start = 0; start < group.ids.length; start += 100) {
      const { error } = await supabaseAdmin
        .from("jobs")
        .update(group.columns)
        .in("id", group.ids.slice(start, start + 100));
      if (error) console.error("job regroup failed", error);
    }
  }
}

/** Workday searches on its side, so it is asked once per country; other sources return everything. */
async function readListings(careersUrl: string | null): Promise<{ fetched: SourceResult; found: RawJob[] }> {
  if (detectSource(careersUrl ?? "")?.kind !== "workday") {
    const fetched = await fetchCompanyJobs(careersUrl, "");
    return { fetched, found: fetched.jobs };
  }
  const [first, ...rest] = COUNTRIES;
  const fetched = await fetchCompanyJobs(careersUrl, first);
  const found = [...fetched.jobs];
  // A board that can't be read once is not asked twenty more times.
  if (fetched.status !== "ok") return { fetched, found };
  let next = 0;
  const worker = async () => {
    for (let country = rest[next++]; country; country = rest[next++]) {
      const more = await fetchCompanyJobs(careersUrl, country);
      if (more.status === "ok") found.push(...more.jobs);
    }
  };
  await Promise.all(Array.from({ length: WORKDAY_CONCURRENCY }, worker));
  return { fetched, found };
}

async function checkCompany(company: CompanyRow, checkedAt: string): Promise<{ ok: boolean; added: number }> {
  const { fetched, found } = await readListings(company.careers_url);

  let status = fetched.status;
  let message = fetched.message;
  let added = 0;
  const matches = dedupeJobs(company.name, found, []).filter((item) => placesOf(item).countries.length > 0);

  const saved = await readSavedJobs(company.id);
  await regroupSavedJobs(saved, company.name, found);

  if (status === "ok" && matches.length > 0) {
    const fresh = dedupeJobs(company.name, matches, saved).slice(0, MAX_NEW_PER_COMPANY);
    for (let start = 0; start < fresh.length; start += 200) {
      const { data: inserted, error } = await supabaseAdmin
        .from("jobs")
        .upsert(
          fresh.slice(start, start + 200).map((item) => ({
            user_id: company.user_id,
            company_id: company.id,
            company_name: company.name,
            title: item.title,
            location: item.location,
            ...filterColumns(item),
            url: item.url,
            posted_at: item.postedAt,
            source: fetched.source,
            first_seen_at: checkedAt,
          })),
          { onConflict: "url", ignoreDuplicates: true },
        )
        .select("id");
      if (error) {
        console.error("job insert failed", error);
        status = "error";
        message = "Listings were found but couldn't be saved.";
        break;
      }
      added += inserted.length;
    }
  }

  const { error: updateError } = await supabaseAdmin
    .from("companies")
    .update({
      last_checked_at: checkedAt,
      last_check_status: status,
      last_check_source: fetched.source,
      last_check_message: message,
      last_check_total: found.length,
      last_check_matched: matches.length,
    })
    .eq("id", company.id);
  if (updateError) console.error("company status update failed", updateError);

  return { ok: status === "ok", added };
}

export async function refreshOffers(batch: number): Promise<RefreshSummary> {
  // Newly listed companies have never been checked, so they are first in line just below.
  const companiesAdded = await verifyCandidates(CANDIDATES_PER_RUN);

  // Least recently checked first, so successive runs work through the whole list.
  const { data: companies, error } = await supabaseAdmin
    .from("companies")
    .select("id, user_id, name, careers_url")
    .order("last_checked_at", { ascending: true, nullsFirst: true })
    .order("id")
    .limit(batch);
  if (error) throw new Error("Couldn't load the companies.");

  const checkedAt = new Date().toISOString();
  // Move them to the back of the queue before the slow part: a run that is cut short must not
  // leave the same slow company first in line for every later run.
  if (companies.length > 0) {
    const { error: claimError } = await supabaseAdmin
      .from("companies")
      .update({ last_checked_at: checkedAt })
      .in(
        "id",
        companies.map((company) => company.id),
      );
    if (claimError) throw new Error("Couldn't start the check.");
  }

  // The limit lives inside the request: at most CONCURRENCY companies in flight.
  let ok = 0;
  let added = 0;
  let next = 0;
  const worker = async () => {
    while (next < companies.length) {
      const company = companies[next++];
      if (!company) continue;
      try {
        const result = await checkCompany(company, checkedAt);
        if (result.ok) ok++;
        added += result.added;
      } catch (cause) {
        console.error("company check failed", company.name, cause);
        await supabaseAdmin
          .from("companies")
          .update({ last_check_status: "error", last_check_message: "Something went wrong checking this company." })
          .eq("id", company.id);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));

  return { checkedAt, checked: companies.length, ok, added, companiesAdded };
}
