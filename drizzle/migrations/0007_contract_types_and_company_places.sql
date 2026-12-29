ALTER TABLE public.jobs ADD COLUMN employment_type text;

CREATE INDEX jobs_employment_type_idx ON public.jobs (employment_type) WHERE employment_type IS NOT NULL;

CREATE OR REPLACE VIEW public.job_place_counts WITH (security_invoker = true) AS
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
WHERE role IS NOT NULL AND cardinality(countries) > 0 GROUP BY role
UNION ALL
SELECT 'contract', employment_type, NULL, count(*)::int FROM public.jobs
WHERE employment_type IS NOT NULL AND cardinality(countries) > 0 GROUP BY employment_type;

CREATE VIEW public.job_company_counts WITH (security_invoker = true) AS
SELECT company_id, NULL::text AS country, NULL::text AS city, count(*)::int AS offers
FROM public.jobs
WHERE cardinality(countries) > 0
GROUP BY company_id
UNION ALL
SELECT company_id, c, NULL::text, count(*)::int
FROM public.jobs, unnest(countries) AS c
WHERE cardinality(countries) > 0
GROUP BY company_id, c
UNION ALL
SELECT company_id, 'LATAM', NULL::text, count(*)::int
FROM public.jobs
WHERE EXISTS (SELECT 1 FROM unnest(countries) AS c WHERE c <> 'Spain')
GROUP BY company_id
UNION ALL
SELECT company_id, c, city_name, count(*)::int
FROM public.jobs, unnest(countries) AS c, unnest(cities) AS city_name
WHERE cardinality(countries) > 0
GROUP BY company_id, c, city_name;

GRANT SELECT ON public.job_company_counts TO anon, authenticated, service_role;

COMMENT ON COLUMN public.jobs.employment_type IS 'Normalized contract type: Full-time, Part-time, Contractor, Internship, Temporary or Other; null when the source does not specify it.';
COMMENT ON VIEW public.job_company_counts IS 'Public company pick-list counts for all offers, each country, LATAM and each city.';