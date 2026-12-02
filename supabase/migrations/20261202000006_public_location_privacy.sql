ALTER TABLE listings ADD COLUMN IF NOT EXISTS public_location text NOT NULL DEFAULT '';

DO $privileges$
DECLARE api_role text;
DECLARE visible_columns text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO visible_columns
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'listings'
    AND column_name NOT IN ('location', 'latitude', 'longitude');
  REVOKE SELECT, INSERT, UPDATE, DELETE ON public.listings FROM PUBLIC;
  REVOKE SELECT (location, latitude, longitude) ON public.listings FROM PUBLIC;
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE SELECT, INSERT, UPDATE, DELETE ON public.listings FROM %I', api_role);
    EXECUTE format('REVOKE SELECT (location, latitude, longitude) ON public.listings FROM %I', api_role);
    EXECUTE format('GRANT SELECT (%s) ON public.listings TO %I', visible_columns, api_role);
  END LOOP;
END;
$privileges$;