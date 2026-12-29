ALTER TABLE public.jobs ADD COLUMN countries text[] NOT NULL DEFAULT '{}', ADD COLUMN cities text[] NOT NULL DEFAULT '{}';
UPDATE public.jobs SET countries = array_remove(ARRAY[country], NULL), cities = array_remove(ARRAY[city], NULL);
CREATE INDEX jobs_countries_idx ON public.jobs USING gin (countries);
CREATE INDEX jobs_cities_idx ON public.jobs USING gin (cities);

CREATE VIEW public.job_place_counts WITH (security_invoker = true) AS
SELECT 'country'::text AS kind, c AS value, NULL::text AS country, count(*)::int AS offers
FROM public.jobs, unnest(countries) AS c GROUP BY c
UNION ALL
SELECT 'region', 'LATAM', NULL, count(*)::int FROM public.jobs
WHERE EXISTS (SELECT 1 FROM unnest(countries) AS c WHERE c <> 'Spain')
UNION ALL
SELECT 'city', city_name, c, count(*)::int
FROM public.jobs, unnest(countries) AS c, unnest(cities) AS city_name GROUP BY city_name, c
UNION ALL
SELECT 'role', role, NULL, count(*)::int FROM public.jobs
WHERE role IS NOT NULL AND cardinality(countries) > 0 GROUP BY role;
GRANT SELECT ON public.job_place_counts TO anon, authenticated, service_role;

COMMENT ON VIEW public.job_facets IS 'DEPRECATED: replaced by job_place_counts';
COMMENT ON COLUMN public.jobs.country IS 'DEPRECATED: replaced by countries; first country only';
COMMENT ON COLUMN public.jobs.city IS 'DEPRECATED: replaced by cities; first city only';