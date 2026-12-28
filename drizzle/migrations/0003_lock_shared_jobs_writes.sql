DROP POLICY "Users manage their own jobs" ON public.jobs;
REVOKE INSERT, UPDATE, DELETE ON public.jobs FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.sync_job_company_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.jobs SET company_name = NEW.name WHERE company_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.sync_job_company_name() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER companies_sync_job_company_name
AFTER UPDATE OF name ON public.companies
FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name)
EXECUTE FUNCTION public.sync_job_company_name();