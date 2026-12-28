ALTER TABLE public.jobs ADD COLUMN country text;
UPDATE public.jobs SET country = 'Argentina' WHERE location ILIKE '%argentina%' OR location ILIKE '%buenos aires%';
CREATE INDEX jobs_country_idx ON public.jobs (country);
CREATE INDEX IF NOT EXISTS jobs_first_seen_at_idx ON public.jobs (first_seen_at DESC, id DESC);
CREATE UNIQUE INDEX jobs_url_key ON public.jobs (url);
COMMENT ON COLUMN public.jobs.status IS 'DEPRECATED: replaced by public.job_marks (one mark per person)';
COMMENT ON TABLE public.watches IS 'DEPRECATED: replaced by the public offers page and its filters';

GRANT SELECT ON public.companies, public.jobs TO anon;
CREATE POLICY "Anyone can read companies" ON public.companies FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Anyone can read jobs" ON public.jobs FOR SELECT TO anon, authenticated USING (true);

CREATE TABLE public.job_marks (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  job_id uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('saved', 'applied', 'ignored')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, job_id)
);
CREATE INDEX job_marks_job_id_idx ON public.job_marks (job_id);
CREATE INDEX job_marks_user_status_idx ON public.job_marks (user_id, status, updated_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_marks TO authenticated;
GRANT ALL ON public.job_marks TO service_role;
ALTER TABLE public.job_marks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own marks" ON public.job_marks FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE TRIGGER job_marks_set_updated_at BEFORE UPDATE ON public.job_marks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();