import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Company = Tables<"companies">;
export type Job = Tables<"jobs">;

/** Every filter is a value picked from a list: nothing is typed. */
export type JobFilters = { company?: string; country?: string; role?: string; city?: string; since?: string };

export const companiesQuery = queryOptions({
  queryKey: ["companies"],
  queryFn: async (): Promise<Company[]> => {
    const { data, error } = await supabase.from("companies").select("*").order("name").order("id");
    if (error) throw error;
    return data;
  },
});

/** Offers per country, city and role; `fresh` counts those found in the last 24 hours. */
export type Facet = { country: string; city: string | null; role: string | null; offers: number; fresh: number };

export const facetsQuery = queryOptions({
  queryKey: ["jobs", "facets"],
  queryFn: async (): Promise<Facet[]> => {
    const { data, error } = await supabase.from("job_facets").select("country, city, role, offers, fresh").order("country").order("city").order("role");
    if (error) throw error;
    return data.flatMap((row) => (row.country ? [{ country: row.country, city: row.city, role: row.role, offers: row.offers ?? 0, fresh: row.fresh ?? 0 }] : []));
  },
});

const PAGE_SIZE = 50;
export const SINCE_DAYS: Record<string, number> = { "1d": 1, "7d": 7, "30d": 30 };

export function jobsQuery(filters: JobFilters) {
  return infiniteQueryOptions({
    queryKey: ["jobs", "list", filters],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<Job[]> => {
      let query = supabase.from("jobs").select("*");
      if (filters.company) query = query.eq("company_id", filters.company);
      if (filters.country) query = query.eq("country", filters.country);
      if (filters.role) query = query.eq("role", filters.role);
      if (filters.city) query = query.eq("city", filters.city);
      const days = filters.since ? SINCE_DAYS[filters.since] : undefined;
      if (days) query = query.gte("first_seen_at", new Date(Date.now() - days * 86_400_000).toISOString());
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

/** The latest weekly searches for new companies, to say when the search is paused. */
export const discoveryQuery = queryOptions({
  queryKey: ["companies", "discovery"],
  queryFn: async () => {
    const { data, error } = await supabase.from("discovery_runs").select("country, status, message, started_at").order("started_at", { ascending: false }).order("id").limit(2);
    if (error) throw error;
    return data;
  },
});
