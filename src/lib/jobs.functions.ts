import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { COUNTRIES } from "./countries";
import { countryOf, dedupeJobs, type RawJob } from "./job-matching";
import { detectSource } from "./job-source-detect";
import { fetchCompanyJobs } from "./job-sources.server";

export type CompanyCheckResult = {
  companyId: string;
  name: string;
  status: "ok" | "needs_manual" | "error";
  source: string;
  message: string | null;
  total: number;
  matched: number;
  added: number;
};

export type RefreshResult = {
  checkedAt: string;
  added: number;
  /** Companies not reached in this run; the next run starts with them. */
  remaining: number;
  results: CompanyCheckResult[];
};

const MAX_COMPANIES = 40;
const MAX_MATCHES_PER_COMPANY = 300;
const CONCURRENCY = 3;

/**
 * Reads the job boards of the shared company list and saves the offers located in
 * Argentina or Spain. Any signed-in person may run it; the list and offers are public,
 * so the writes go through the service role after the caller is verified.
 */
export const refreshOffers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<RefreshResult> => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Least recently checked first, so repeated runs work through a long list.
    const {
      data: companies,
      error: companiesError,
      count,
    } = await supabase
      .from("companies")
      .select("id, name, careers_url", { count: "exact" })
      .order("last_checked_at", { ascending: true, nullsFirst: true })
      .order("id")
      .limit(MAX_COMPANIES);
    if (companiesError) throw new Error("Couldn't load the companies.");

    const remaining = Math.max(0, (count ?? companies.length) - companies.length);
    const checkedAt = new Date().toISOString();

    const checkCompany = async (company: (typeof companies)[number]): Promise<CompanyCheckResult> => {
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

      if (status === "ok" && matches.length > 0) {
        const existing: { url: string; title: string; location: string }[] = [];
        for (let page = 0; page < 10; page++) {
          const { data: rows, error } = await supabase
            .from("jobs")
            .select("url, title, location")
            .eq("company_id", company.id)
            .order("id")
            .range(page * 1000, page * 1000 + 999);
          if (error) throw new Error("Couldn't read saved jobs.");
          existing.push(...rows);
          if (rows.length < 1000) break;
        }

        const fresh = dedupeJobs(company.name, matches, existing);
        for (let start = 0; start < fresh.length; start += 200) {
          const { data: inserted, error } = await supabaseAdmin
            .from("jobs")
            .upsert(
              fresh.slice(start, start + 200).map((item) => ({
                user_id: userId,
                company_id: company.id,
                company_name: company.name,
                title: item.title,
                location: item.location,
                country: countryOf(item.location),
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

      return { companyId: company.id, name: company.name, status, source: fetched.source, message, total: found.length, matched: matches.length, added };
    };

    // Limit lives inside the request: at most CONCURRENCY companies in flight.
    const results: CompanyCheckResult[] = [];
    let next = 0;
    const worker = async () => {
      while (next < companies.length) {
        const index = next++;
        const company = companies[index];
        if (!company) continue;
        try {
          results[index] = await checkCompany(company);
        } catch (error) {
          console.error("company check failed", error);
          results[index] = { companyId: company.id, name: company.name, status: "error", source: "Unknown", message: "Something went wrong checking this company.", total: 0, matched: 0, added: 0 };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, companies.length) }, worker));

    return { checkedAt, added: results.reduce((sum, item) => sum + item.added, 0), remaining, results };
  });
