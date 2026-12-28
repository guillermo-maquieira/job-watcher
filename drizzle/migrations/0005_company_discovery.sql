CREATE TABLE public.company_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country text NOT NULL,
  name text NOT NULL,
  careers_url text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'added', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz
);
CREATE INDEX company_candidates_status_idx ON public.company_candidates (status, created_at, id);
GRANT ALL ON public.company_candidates TO service_role;
ALTER TABLE public.company_candidates ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country text NOT NULL,
  week text NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ok', 'paused', 'failed')),
  message text,
  candidates integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (country, week)
);
CREATE INDEX discovery_runs_started_at_idx ON public.discovery_runs (started_at DESC);
GRANT SELECT ON public.discovery_runs TO anon, authenticated;
GRANT ALL ON public.discovery_runs TO service_role;
ALTER TABLE public.discovery_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read discovery runs" ON public.discovery_runs FOR SELECT TO anon, authenticated USING (true);