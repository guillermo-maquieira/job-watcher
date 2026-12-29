// Daily search for more companies, one country a day in turn. The model only proposes candidates (kept in a private
// waiting list); the hourly update reads each candidate's job board and lists the company
// only when it has openings in a covered country.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { findCandidates } from "./company-suggestions.server";
import { COUNTRIES, isCountry, type Country } from "./countries";
import { normalizeJobUrl, normalizeText, placesOf } from "./job-matching";
import { fetchCompanyJobs } from "./job-sources.server";

/** Companies added automatically have no person behind them. */
const NO_OWNER = "00000000-0000-0000-0000-000000000000";
const STALE_RUN_MS = 15 * 60_000;
/** Model calls allowed per country per week, counting retries of cut-off runs. */
const MAX_ATTEMPTS = 3;

/** ISO-style week key: one search per country per week, however often the route is called. */
function weekKey(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** The country to search today: one whose search was cut off this week, else the one searched longest ago. */
async function nextCountry(): Promise<Country> {
  const { data, error } = await supabaseAdmin.from("discovery_runs").select("country, week, status, candidates").order("started_at", { ascending: false }).order("id").limit(200);
  if (error) throw new Error("Couldn't read the earlier searches.");
  const week = weekKey(new Date());
  const cutOff = data.find((run) => run.week === week && run.status === "running" && run.candidates < MAX_ATTEMPTS - 1);
  if (cutOff && isCountry(cutOff.country)) return cutOff.country;
  // Newest first, so a higher position means searched longer ago; never searched comes first.
  const age = (country: Country) => {
    const position = data.findIndex((run) => run.country === country);
    return position === -1 ? Infinity : position;
  };
  return COUNTRIES.reduce((oldest, country) => (age(country) > age(oldest) ? country : oldest));
}

export type DiscoveryResult = { country: Country; status: "skipped" | "ok" | "paused" | "failed"; candidates: number };

export async function discoverCompanies(requested?: Country): Promise<DiscoveryResult> {
  const country = requested ?? (await nextCountry());
  // The run row is the lock: a second call in the same week fails the unique key. A run cut off
  // mid-way stays "running"; after STALE_RUN_MS it may be taken over, at most MAX_ATTEMPTS times.
  const week = weekKey(new Date());
  let { data: run } = await supabaseAdmin.from("discovery_runs").insert({ country, week }).select("id").maybeSingle();
  if (!run) {
    const { data: stale } = await supabaseAdmin
      .from("discovery_runs")
      .select("id, candidates")
      .eq("country", country)
      .eq("week", week)
      .eq("status", "running")
      .lt("started_at", new Date(Date.now() - STALE_RUN_MS).toISOString())
      .lt("candidates", MAX_ATTEMPTS - 1)
      .maybeSingle();
    if (!stale) return { country, status: "skipped", candidates: 0 };
    // While running, `candidates` counts takeovers; the status guard lets only one caller win.
    const { data: taken } = await supabaseAdmin
      .from("discovery_runs")
      .update({ started_at: new Date().toISOString(), candidates: stale.candidates + 1 })
      .eq("id", stale.id)
      .eq("status", "running")
      .eq("candidates", stale.candidates)
      .select("id")
      .maybeSingle();
    if (!taken) return { country, status: "skipped", candidates: 0 };
    run = taken;
  }

  const { data: companies, error } = await supabaseAdmin.from("companies").select("name").order("name").limit(1000);
  const result = error ? ({ candidates: [], error: "Couldn't read the company list.", paused: false } as const) : await findCandidates(country, companies.map((company) => company.name));

  if (result.error !== null) {
    const status = result.paused ? "paused" : "failed";
    await supabaseAdmin.from("discovery_runs").update({ status, message: result.error }).eq("id", run.id);
    return { country, status, candidates: 0 };
  }

  let saved = 0;
  if (result.candidates.length > 0) {
    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("company_candidates")
      .upsert(
        result.candidates.map((item) => ({ country, name: item.name.slice(0, 120), careers_url: item.careersUrl })),
        { onConflict: "careers_url", ignoreDuplicates: true },
      )
      .select("id");
    if (insertError) {
      console.error("candidate insert failed", insertError);
      await supabaseAdmin.from("discovery_runs").update({ status: "failed", message: "The candidates couldn't be saved." }).eq("id", run.id);
      return { country, status: "failed", candidates: 0 };
    }
    saved = inserted.length;
  }
  await supabaseAdmin.from("discovery_runs").update({ status: "ok", candidates: saved }).eq("id", run.id);
  return { country, status: "ok", candidates: saved };
}

/** Reads the job boards of a few waiting candidates and lists the ones with openings in a covered country. */
export async function verifyCandidates(limit: number): Promise<number> {
  const { data: pending, error } = await supabaseAdmin
    .from("company_candidates")
    .select("id, country, name, careers_url")
    .eq("status", "pending")
    .order("created_at")
    .order("id")
    .limit(limit);
  if (error || pending.length === 0) return 0;

  const { data: companies, error: companiesError } = await supabaseAdmin.from("companies").select("name, careers_url").order("id").limit(1000);
  if (companiesError) return 0;
  const knownUrls = new Set(companies.map((company) => normalizeJobUrl(company.careers_url ?? "").toLowerCase()));
  const knownNames = new Set(companies.map((company) => normalizeText(company.name)));

  let added = 0;
  await Promise.all(
    pending.map(async (candidate) => {
      let status: "added" | "rejected" = "rejected";
      try {
        const known = knownUrls.has(normalizeJobUrl(candidate.careers_url).toLowerCase()) || knownNames.has(normalizeText(candidate.name));
        if (!known) {
          const fetched = await fetchCompanyJobs(candidate.careers_url, candidate.country);
          const local = fetched.status === "ok" && fetched.jobs.some((job) => placesOf(job).countries.length > 0);
          if (local) {
            const { error: insertError } = await supabaseAdmin.from("companies").insert({ user_id: NO_OWNER, name: candidate.name, careers_url: candidate.careers_url });
            if (insertError) throw insertError;
            knownNames.add(normalizeText(candidate.name));
            status = "added";
            added++;
          }
        }
      } catch (cause) {
        console.error("candidate check failed", candidate.name, cause);
      }
      await supabaseAdmin.from("company_candidates").update({ status, checked_at: new Date().toISOString() }).eq("id", candidate.id);
    }),
  );
  return added;
}
