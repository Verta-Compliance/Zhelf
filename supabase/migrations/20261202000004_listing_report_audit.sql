REVOKE UPDATE ON public.listing_reports FROM PUBLIC;
DO $privileges$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE UPDATE ON public.listing_reports FROM %I', api_role);
  END LOOP;
END;
$privileges$;