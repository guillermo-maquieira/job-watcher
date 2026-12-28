ALTER TABLE public.jobs ADD COLUMN role text, ADD COLUMN city text;
CREATE INDEX jobs_role_idx ON public.jobs (role);
CREATE INDEX jobs_city_idx ON public.jobs (city);

DROP POLICY "Users manage their own companies" ON public.companies;
REVOKE INSERT, UPDATE, DELETE ON public.companies FROM authenticated, anon;

DROP POLICY "Users manage their own marks" ON public.job_marks;
REVOKE ALL ON public.job_marks FROM authenticated, anon;
COMMENT ON TABLE public.job_marks IS 'DEPRECATED: the app has no sign-in, so there are no personal marks';

DROP POLICY "Users manage their own watches" ON public.watches;
REVOKE ALL ON public.watches FROM authenticated, anon;

DROP POLICY "Users can read their own roles" ON public.user_roles;
REVOKE ALL ON public.user_roles FROM authenticated, anon;
COMMENT ON TABLE public.user_roles IS 'DEPRECATED: the app has no sign-in and no administrator';

CREATE VIEW public.job_facets WITH (security_invoker = true) AS
SELECT country, city, role,
       count(*)::int AS offers,
       (count(*) FILTER (WHERE first_seen_at >= now() - interval '24 hours'))::int AS fresh
FROM public.jobs
WHERE country IS NOT NULL
GROUP BY country, city, role;
GRANT SELECT ON public.job_facets TO anon, authenticated;