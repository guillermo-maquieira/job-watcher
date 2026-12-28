CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  linkedin_url text,
  careers_url text,
  notes text,
  last_checked_at timestamptz,
  last_check_status text,
  last_check_source text,
  last_check_message text,
  last_check_total integer,
  last_check_matched integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT companies_last_check_status_check CHECK (last_check_status IS NULL OR last_check_status IN ('ok','needs_manual','error'))
);
CREATE INDEX companies_user_id_name_idx ON public.companies (user_id, name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own companies" ON public.companies FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER companies_set_updated_at BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.watches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  location text NOT NULL DEFAULT '',
  include_remote boolean NOT NULL DEFAULT false,
  keywords text NOT NULL DEFAULT '',
  company_ids uuid[] NOT NULL DEFAULT '{}',
  last_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX watches_user_id_created_at_idx ON public.watches (user_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.watches TO authenticated;
GRANT ALL ON public.watches TO service_role;
ALTER TABLE public.watches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own watches" ON public.watches FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER watches_set_updated_at BEFORE UPDATE ON public.watches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  company_name text NOT NULL,
  title text NOT NULL,
  location text NOT NULL DEFAULT '',
  url text NOT NULL,
  posted_at timestamptz,
  status text NOT NULL DEFAULT 'new',
  source text,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jobs_status_check CHECK (status IN ('new','saved','applied','ignored')),
  CONSTRAINT jobs_user_url_unique UNIQUE (user_id, url)
);
CREATE INDEX jobs_user_first_seen_idx ON public.jobs (user_id, first_seen_at DESC, id);
CREATE INDEX jobs_company_id_idx ON public.jobs (company_id);
CREATE INDEX jobs_user_status_idx ON public.jobs (user_id, status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.jobs TO authenticated;
GRANT ALL ON public.jobs TO service_role;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage their own jobs" ON public.jobs FOR ALL TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE TRIGGER jobs_set_updated_at BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();