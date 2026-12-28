import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Company = Tables<"companies">;
export type Job = Tables<"jobs">;

/** What a signed-in person can mark an offer as. Marks are private to them. */
export const MARKS = ["saved", "applied", "ignored"] as const;
export type Mark = (typeof MARKS)[number];
export type JobWithMark = Job & { mark: Mark | null };

export type JobFilters = { company?: string; country?: string; mark?: string; location?: string; q?: string; since?: string };

const isMark = (value: string): value is Mark => (MARKS as readonly string[]).includes(value);
const like = (value: string) => `%${value.replace(/[%_\\]/g, "\\$&")}%`;

export const companiesQuery = queryOptions({
  queryKey: ["companies"],
  queryFn: async (): Promise<Company[]> => {
    const { data, error } = await supabase.from("companies").select("*").order("name").order("id");
    if (error) throw error;
    return data;
  },
});

export type JobCounts = { latest: number; Argentina: number; Spain: number; lastCheckAt: string | null } & Record<Mark, number>;

function baseCount() {
  return supabase.from("jobs").select("id", { count: "exact", head: true });
}

async function countJobs(apply: (query: ReturnType<typeof baseCount>) => ReturnType<typeof baseCount>): Promise<number> {
  const { count, error } = await apply(baseCount());
  if (error) throw error;
  return count ?? 0;
}

async function countMarks(mark: Mark): Promise<number> {
  const { count, error } = await supabase.from("job_marks").select("job_id", { count: "exact", head: true }).eq("status", mark);
  if (error) throw error;
  return count ?? 0;
}

/** `userId` only keys the cache: marks are filtered to the signed-in person by the database. */
export function jobCountsQuery(userId: string | null) {
  return queryOptions({
    queryKey: ["jobs", "counts", userId],
    queryFn: async (): Promise<JobCounts> => {
      const { data: last, error } = await supabase
        .from("companies")
        .select("last_checked_at")
        .not("last_checked_at", "is", null)
        .order("last_checked_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      const lastCheckAt = last[0]?.last_checked_at ?? null;
      const [latest, argentina, spain, saved, applied, ignored] = await Promise.all([
        lastCheckAt ? countJobs((q) => q.gte("first_seen_at", lastCheckAt)) : Promise.resolve(0),
        countJobs((q) => q.eq("country", "Argentina")),
        countJobs((q) => q.eq("country", "Spain")),
        userId ? countMarks("saved") : Promise.resolve(0),
        userId ? countMarks("applied") : Promise.resolve(0),
        userId ? countMarks("ignored") : Promise.resolve(0),
      ]);
      return { latest, Argentina: argentina, Spain: spain, saved, applied, ignored, lastCheckAt };
    },
  });
}

const PAGE_SIZE = 50;
const SINCE_DAYS: Record<string, number> = { "1d": 1, "7d": 7, "30d": 30 };

/** ISO date offers must be found after, null for no limit, or "none" when nothing can match. */
function sinceDate(filters: JobFilters, lastCheckAt: string | null): string | null | "none" {
  if (filters.since === "latest") return lastCheckAt ?? "none";
  const days = filters.since ? SINCE_DAYS[filters.since] : undefined;
  return days ? new Date(Date.now() - days * 86_400_000).toISOString() : null;
}

export function jobsQuery(filters: JobFilters, lastCheckAt: string | null, userId: string | null) {
  return infiniteQueryOptions({
    queryKey: ["jobs", "list", filters, lastCheckAt, userId],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<JobWithMark[]> => {
      const since = sinceDate(filters, lastCheckAt);
      if (since === "none") return [];

      // Filtering by a mark starts from the person's own marks, most recently marked first.
      if (filters.mark && isMark(filters.mark)) {
        if (!userId) return [];
        let query = supabase.from("job_marks").select("status, jobs!inner(*)").eq("status", filters.mark);
        if (filters.company) query = query.eq("jobs.company_id", filters.company);
        if (filters.country) query = query.eq("jobs.country", filters.country);
        if (filters.location) query = query.ilike("jobs.location", like(filters.location));
        if (filters.q) query = query.ilike("jobs.title", like(filters.q));
        if (since) query = query.gte("jobs.first_seen_at", since);
        const { data, error } = await query
          .order("updated_at", { ascending: false })
          .order("job_id")
          .range(pageParam, pageParam + PAGE_SIZE - 1);
        if (error) throw error;
        return data.map((row) => ({ ...row.jobs, mark: isMark(row.status) ? row.status : null }));
      }

      let query = supabase.from("jobs").select("*");
      if (filters.company) query = query.eq("company_id", filters.company);
      if (filters.country) query = query.eq("country", filters.country);
      if (filters.location) query = query.ilike("location", like(filters.location));
      if (filters.q) query = query.ilike("title", like(filters.q));
      if (since) query = query.gte("first_seen_at", since);
      const { data, error } = await query
        .order("first_seen_at", { ascending: false })
        .order("id", { ascending: false })
        .range(pageParam, pageParam + PAGE_SIZE - 1);
      if (error) throw error;

      const marks = new Map<string, Mark>();
      if (userId && data.length > 0) {
        const { data: rows, error: marksError } = await supabase
          .from("job_marks")
          .select("job_id, status")
          .in(
            "job_id",
            data.map((job) => job.id),
          );
        if (marksError) throw marksError;
        for (const row of rows) if (isMark(row.status)) marks.set(row.job_id, row.status);
      }
      return data.map((job) => ({ ...job, mark: marks.get(job.id) ?? null }));
    },
    getNextPageParam: (lastPage, pages) => (lastPage.length < PAGE_SIZE ? undefined : pages.reduce((sum, page) => sum + page.length, 0)),
  });
}
