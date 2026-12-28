import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Company = Tables<"companies">;
export type Watch = Tables<"watches">;
export type Job = Tables<"jobs">;

export const JOB_STATUSES = ["new", "saved", "applied", "ignored"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export type JobFilters = { company?: string; status?: string; location?: string; since?: string };

export const companiesQuery = queryOptions({
  queryKey: ["companies"],
  queryFn: async (): Promise<Company[]> => {
    const { data, error } = await supabase.from("companies").select("*").order("name").order("id");
    if (error) throw error;
    return data;
  },
});

export const watchesQuery = queryOptions({
  queryKey: ["watches"],
  queryFn: async (): Promise<Watch[]> => {
    const { data, error } = await supabase.from("watches").select("*").order("created_at", { ascending: false }).order("id");
    if (error) throw error;
    return data;
  },
});

export type JobCounts = Record<JobStatus, number> & { latest: number; lastCheckAt: string | null };

async function countJobs(apply: (query: ReturnType<typeof baseCount>) => ReturnType<typeof baseCount>): Promise<number> {
  const { count, error } = await apply(baseCount());
  if (error) throw error;
  return count ?? 0;
}

function baseCount() {
  return supabase.from("jobs").select("id", { count: "exact", head: true });
}

export const jobCountsQuery = queryOptions({
  queryKey: ["jobs", "counts"],
  queryFn: async (): Promise<JobCounts> => {
    const { data: last, error } = await supabase
      .from("watches")
      .select("last_checked_at")
      .not("last_checked_at", "is", null)
      .order("last_checked_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const lastCheckAt = last[0]?.last_checked_at ?? null;
    const [fresh, saved, applied, ignored, latest] = await Promise.all([
      countJobs((q) => q.eq("status", "new")),
      countJobs((q) => q.eq("status", "saved")),
      countJobs((q) => q.eq("status", "applied")),
      countJobs((q) => q.eq("status", "ignored")),
      lastCheckAt ? countJobs((q) => q.gte("first_seen_at", lastCheckAt)) : Promise.resolve(0),
    ]);
    return { new: fresh, saved, applied, ignored, latest, lastCheckAt };
  },
});

const PAGE_SIZE = 50;
const SINCE_DAYS: Record<string, number> = { "1d": 1, "7d": 7, "30d": 30 };

export function jobsQuery(filters: JobFilters, lastCheckAt: string | null) {
  return infiniteQueryOptions({
    queryKey: ["jobs", "list", filters, lastCheckAt],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<Job[]> => {
      let query = supabase.from("jobs").select("*");
      if (filters.company) query = query.eq("company_id", filters.company);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.location) query = query.ilike("location", `%${filters.location.replace(/[%_\\]/g, "\\$&")}%`);
      if (filters.since === "latest") {
        if (!lastCheckAt) return [];
        query = query.gte("first_seen_at", lastCheckAt);
      } else if (filters.since) {
        const days = SINCE_DAYS[filters.since];
        if (days) query = query.gte("first_seen_at", new Date(Date.now() - days * 86_400_000).toISOString());
      }
      const { data, error } = await query
        .order("first_seen_at", { ascending: false })
        .order("id", { ascending: false })
        .range(pageParam, pageParam + PAGE_SIZE - 1);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (lastPage, pages) => (lastPage.length < PAGE_SIZE ? undefined : pages.reduce((sum, page) => sum + page.length, 0)),
  });
}
