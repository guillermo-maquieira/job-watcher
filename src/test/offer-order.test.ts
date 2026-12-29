import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { COUNTRIES, countriesForDisplay, LATAM } from "@/lib/countries";
import { jobsQuery, type JobFilters } from "@/lib/queries";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

type Row = { id: string; posted_at: string | null; first_seen_at: string };
let orders: { key: keyof Row; ascending: boolean; nullsFirst?: boolean }[];
let ranges: number[][];
const fixture: Row[] = [
  { id: "july", posted_at: "2026-07-27T15:00:00Z", first_seen_at: "2026-12-29T15:00:00Z" },
  { id: "december", posted_at: "2026-12-28T15:00:00Z", first_seen_at: "2026-12-28T15:00:00Z" },
  ...Array.from({ length: 52 }, (_, i) => ({ id: `unknown-${i.toString().padStart(2, "0")}`, posted_at: null, first_seen_at: "2026-12-29T16:00:00Z" })),
];

beforeEach(() => {
  orders = [];
  ranges = [];
  const builder = {
    select: vi.fn(() => builder), eq: vi.fn(() => builder), overlaps: vi.fn(() => builder),
    contains: vi.fn(() => builder), not: vi.fn(() => builder), gte: vi.fn(() => builder),
    order: vi.fn((key: keyof Row, options: { ascending: boolean; nullsFirst?: boolean }) => {
      orders.push({ key, ...options });
      return builder;
    }),
    range: vi.fn(async (start: number, end: number) => {
      ranges.push([start, end]);
      const sorted = [...fixture].sort((a, b) => {
        for (const order of orders) {
          const left = a[order.key];
          const right = b[order.key];
          if (left === right) continue;
          if (left === null) return order.nullsFirst ? -1 : 1;
          if (right === null) return order.nullsFirst ? 1 : -1;
          return (left < right ? -1 : 1) * (order.ascending ? 1 : -1);
        }
        return 0;
      });
      return { data: sorted.slice(start, end + 1), error: null };
    }),
  };
  from.mockReturnValue(builder);
});

describe("offer posting-date order", () => {
  const filters: JobFilters[] = [
    {}, ...[...COUNTRIES, LATAM].map((country) => ({ country })),
    { country: "Argentina", city: "Buenos Aires", company: "acme", role: "Engineering", contract: "Full-time", since: "7d" },
    { country: "Brazil", contract: "Part-time" }, { country: "Spain", city: "Madrid", since: "30d" },
  ];
  it.each(filters)("puts December before July and unknown dates last for %j", async (filter) => {
    const client = new QueryClient();
    const result = await client.fetchInfiniteQuery(jobsQuery(filter));
    expect(result.pages[0]?.map((row) => row.id).slice(0, 3)).toEqual(["december", "july", "unknown-51"]);
    expect(orders).toEqual([
      { key: "posted_at", ascending: false, nullsFirst: false },
      { key: "first_seen_at", ascending: false },
      { key: "id", ascending: false },
    ]);
    client.clear();
  });

  it("keeps posting-date order and stable ties across Show more pages", async () => {
    const client = new QueryClient();
    const result = await client.fetchInfiniteQuery({ ...jobsQuery({ country: "Argentina" }), pages: 2 });
    const ids = result.pages.flat().map((row) => row.id);
    expect(ids).toEqual(["december", "july", ...fixture.slice(2).map((row) => row.id).reverse()]);
    expect(new Set(ids).size).toBe(54);
    expect(ranges).toEqual([[0, 49], [50, 99]]);
    client.clear();
  });
});

describe("selected country flag first", () => {
  it.each(COUNTRIES)("prioritizes %s without losing other countries or mutating them", (country) => {
    const places = [LATAM, ...COUNTRIES.filter((place) => place !== country), country];
    const original = [...places];
    expect(countriesForDisplay(places, country)).toEqual([country, ...places.filter((place) => place !== country)]);
    expect(places).toEqual(original);
  });
  it("shows Argentina before Brazil when Argentina is selected", () => {
    expect(countriesForDisplay(["Brazil", "Argentina"], "Argentina")).toEqual(["Argentina", "Brazil"]);
  });
  it("keeps the original places when no matching country is selected", () => {
    expect(countriesForDisplay(["Brazil", "Argentina"], LATAM)).toEqual(["Brazil", "Argentina"]);
    expect(countriesForDisplay(["Brazil", "Argentina"])).toEqual(["Brazil", "Argentina"]);
  });
});