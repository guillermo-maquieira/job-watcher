import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dedupeJobs, matchesWatch, parseTerms } from "./job-matching";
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

export type WatchCheckResult = {
  checkedAt: string;
  added: number;
  skipped: number;
  results: CompanyCheckResult[];
};

const MAX_COMPANIES = 40;
const MAX_MATCHES_PER_COMPANY = 300;
const CONCURRENCY = 3;

export const runWatchCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ watchId: z.uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<WatchCheckResult> => {
    const { supabase, userId } = context;

    const { data: watch, error: watchError } = await supabase
      .from("watches")
      .select("id, location, include_remote, keywords, company_ids")
      .eq("id", data.watchId)
      .maybeSingle();
    if (watchError) throw new Error("Couldn't load this watch.");
    if (!watch) throw new Error("This watch no longer exists.");

    let companyQuery = supabase.from("companies").select("id, name, careers_url").order("name").limit(MAX_COMPANIES + 1);
    if (watch.company_ids.length > 0) companyQuery = companyQuery.in("id", watch.company_ids);
    const { data: companyRows, error: companiesError } = await companyQuery;
    if (companiesError) throw new Error("Couldn't load your companies.");

    const companies = companyRows.slice(0, MAX_COMPANIES);
    const skipped = companyRows.length - companies.length;
    const checkedAt = new Date().toISOString();
    const rule = { location: watch.location, includeRemote: watch.include_remote, keywords: watch.keywords };
    const terms = parseTerms(watch.keywords);
    const places = parseTerms(watch.location);
    // Sent only to sources that search on their side, to narrow very large job boards.
    const searchText = terms.length === 1 ? (terms[0] ?? "") : terms.length === 0 && places.length === 1 && !watch.include_remote ? (places[0] ?? "") : "";

    const checkCompany = async (company: (typeof companies)[number]): Promise<CompanyCheckResult> => {
      const fetched = await fetchCompanyJobs(company.careers_url, searchText);
      let status = fetched.status;
      let message = fetched.message;
      let added = 0;
      const matches = fetched.jobs.filter((item) => matchesWatch(item, rule)).slice(0, MAX_MATCHES_PER_COMPANY);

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
          const { data: inserted, error } = await supabase
            .from("jobs")
            .upsert(
              fresh.slice(start, start + 200).map((item) => ({
                user_id: userId,
                company_id: company.id,
                company_name: company.name,
                title: item.title,
                location: item.location,
                url: item.url,
                posted_at: item.postedAt,
                status: "new",
                source: fetched.source,
                first_seen_at: checkedAt,
              })),
              { onConflict: "user_id,url", ignoreDuplicates: true },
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

      const { error: updateError } = await supabase
        .from("companies")
        .update({
          last_checked_at: checkedAt,
          last_check_status: status,
          last_check_source: fetched.source,
          last_check_message: message,
          last_check_total: fetched.jobs.length,
          last_check_matched: matches.length,
        })
        .eq("id", company.id);
      if (updateError) console.error("company status update failed", updateError);

      return { companyId: company.id, name: company.name, status, source: fetched.source, message, total: fetched.jobs.length, matched: matches.length, added };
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

    const { error: watchUpdateError } = await supabase.from("watches").update({ last_checked_at: checkedAt }).eq("id", watch.id);
    if (watchUpdateError) console.error("watch update failed", watchUpdateError);

    return { checkedAt, added: results.reduce((sum, item) => sum + item.added, 0), skipped, results };
  });
