import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { LATAM, LATAM_PLACES } from "@/lib/countries";
import type { Tables } from "@/integrations/supabase/types";

export type Company = Tables<"companies">;
export type Job = Tables<"jobs">;

/** Every filter is a value picked from a list: nothing is typed. */
export type JobFilters = { company?: string; country?: string; role?: string; city?: string; contract?: string; since?: string };

export const companiesQuery = queryOptions({
  queryKey: ["companies"],
  queryFn: async (): Promise<Company[]> => {
    const { data, error } = await supabase.from("companies").select("*").order("name").order("id");
    if (error) throw error;
    return data;
  },
});

/**
 * How many offers each pick has. An offer open in several places counts once in each.
 * "city" rows also carry the country; the "region" row is every offer in Latin America.
 */
export type PlaceCount = { kind: string; value: string; country: string | null; offers: number };

export const placeCountsQuery = queryOptions({
  queryKey: ["jobs", "place-counts"],
  queryFn: async (): Promise<PlaceCount[]> => {
    const { data, error } = await supabase
      .from("job_place_counts")
      .select("kind, value, country, offers")
      .order("offers", { ascending: false })
      .order("kind")
      .order("value")
      .order("country");
    if (error) throw error;
    return data.flatMap((row) => (row.kind && row.value ? [{ kind: row.kind, value: row.value, country: row.country, offers: row.offers ?? 0 }] : []));
  },
});

/** Company IDs that actually have offers in the selected place. */
export function companyOptionsQuery(filters: Pick<JobFilters, "country" | "city">) {
  return queryOptions({
    queryKey: ["jobs", "company-options", filters.country ?? "", filters.city ?? ""],
    queryFn: async (): Promise<string[]> => {
      let query = supabase.from("job_company_counts").select("company_id, country, city, offers");
      if (filters.city) {
        query = query.eq("city", filters.city);
        if (filters.country === LATAM) query = query.neq("country", "Spain");
        else if (filters.country) query = query.eq("country", filters.country);
      } else if (filters.country) {
        query = query.eq("country", filters.country).is("city", null);
      } else {
        query = query.is("country", null).is("city", null);
      }
      const { data, error } = await query.order("offers", { ascending: false }).order("company_id");
      if (error) throw error;
      return [...new Set(data.flatMap((row) => (row.company_id ? [row.company_id] : [])))];
    },
  });
}

const PAGE_SIZE = 50;
export const SINCE_DAYS: Record<string, number> = { "7d": 7, "30d": 30 };

export function jobsQuery(filters: JobFilters) {
  return infiniteQueryOptions({
    queryKey: ["jobs", "list", filters],
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<Job[]> => {
      let query = supabase.from("jobs").select("*");
      if (filters.company) query = query.eq("company_id", filters.company);
      if (filters.country === LATAM) query = query.overlaps("countries", LATAM_PLACES);
      else if (filters.country) query = query.contains("countries", [filters.country]);
      else query = query.not("countries", "eq", "{}");
      if (filters.role) query = query.eq("role", filters.role);
      if (filters.city) query = query.contains("cities", [filters.city]);
      if (filters.contract) query = query.eq("employment_type", filters.contract);
      const days = filters.since ? SINCE_DAYS[filters.since] : undefined;
      if (days) query = query.gte("first_seen_at", new Date(Date.now() - days * 86_400_000).toISOString());
      const { data, error } = await query
        // New offers first; among those found in the same check, the most recently posted first.
        .order("first_seen_at", { ascending: false })
        .order("posted_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(pageParam, pageParam + PAGE_SIZE - 1);
      if (error) throw error;
      return data;
    },
    getNextPageParam: (lastPage, pages) => (lastPage.length < PAGE_SIZE ? undefined : pages.reduce((sum, page) => sum + page.length, 0)),
  });
}

/** The latest search for new companies, to say when it is paused. */
export const discoveryQuery = queryOptions({
  queryKey: ["companies", "discovery"],
  queryFn: async () => {
    const { data, error } = await supabase.from("discovery_runs").select("country, status, message, started_at").order("started_at", { ascending: false }).order("id").limit(1);
    if (error) throw error;
    return data;
  },
});
