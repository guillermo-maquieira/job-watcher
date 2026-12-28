// The automatic update: reads the job boards of the companies checked longest ago and saves
// their offers located in Argentina or Spain. Called only by the scheduled route.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { verifyCandidates } from "./company-discovery.server";
import { COUNTRIES } from "./countries";
import { cityOf, countryOf, dedupeJobs, roleOf, type RawJob } from "./job-matching";
import { detectSource } from "./job-source-detect";
import { fetchCompanyJobs } from "./job-sources.server";

export type RefreshSummary = { checkedAt: string; checked: number; ok: number; added: number; companiesAdded: number };

const CANDIDATES_PER_RUN = 4;

const MAX_MATCHES_PER_COMPANY = 300;
const CONCURRENCY = 3;

type CompanyRow = { id: string; user_id: string; name: string; careers_url: string | null };
type SavedJob = { id: string; url: string; title: string; location: string; role: string | null; city: string | null };

async function readSavedJobs(companyId: string): Promise<SavedJob[]> {
  const saved: SavedJob[] = [];
  for (let page = 0; page < 10; page++) {
    const { data, error } = await supabaseAdmin
      .from("jobs")
      .select("id, url, title, location, role, city")
      .eq("company_id", companyId)
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error("Couldn't read saved jobs.");
    saved.push(...data);
    if (data.length < 1000) break;
  }
  return saved;
}

/** Keeps the role and city of saved offers in step with the current rules. */
async function regroupSavedJobs(saved: SavedJob[]): Promise<void> {
  const groups = new Map<string, { role: string; city: string | null; ids: string[] }>();
  for (const job of saved) {
    const role = roleOf(job.title);
    const city = cityOf(job);
    if (job.role === role && job.city === city) continue;
    const key = `${role}|${city ?? ""}`;
    const group = groups.get(key) ?? { role, city, ids: [] };
    group.ids.push(job.id);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    for (let start = 0; start < group.ids.length; start += 100) {
      const { error } = await supabaseAdmin
        .from("jobs")
        .update({ role: group.role, city: group.city })
        .in("id", group.ids.slice(start, start + 100));
      if (error) console.error("job regroup failed", error);
    }
  }
}

async function checkCompany(company: CompanyRow, checkedAt: string): Promise<{ ok: boolean; added: number }> {
  // Workday searches on its side, so it is asked once per country; other sources return everything.
  const searches: readonly string[] = detectSource(company.careers_url ?? "")?.kind === "workday" ? COUNTRIES : [""];
  let fetched = await fetchCompanyJobs(company.careers_url, searches[0] ?? "");
  const found: RawJob[] = [...fetched.jobs];
  for (const text of searches.slice(1)) {
    const more = await fetchCompanyJobs(company.careers_url, text);
    if (more.status === "ok") {
      found.push(...more.jobs);
      if (fetched.status !== "ok") fetched = more;
    }
  }

  let status = fetched.status;
  let message = fetched.message;
  let added = 0;
  const matches = found.filter((item) => countryOf(item.location) !== null).slice(0, MAX_MATCHES_PER_COMPANY);

  const saved = await readSavedJobs(company.id);
  await regroupSavedJobs(saved);

  if (status === "ok" && matches.length > 0) {
    const fresh = dedupeJobs(company.name, matches, saved);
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
            country: countryOf(item.location),
            city: cityOf(item),
            role: roleOf(item.title),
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
