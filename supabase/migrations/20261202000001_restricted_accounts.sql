CREATE OR REPLACE FUNCTION zhelf_account_active(user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM users WHERE id = user_id
      AND (deleted_at IS NOT NULL OR suspended_at IS NOT NULL)
  );
$$;

DO $policies$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'listings', 'offers', 'transactions', 'swaps', 'reviews',
    'saved_listings', 'conversations', 'messages', 'listing_reports',
    'categories', 'user_roles', 'notifications', 'notification_preferences',
    'user_blocks', 'audit_logs', 'payments', 'payment_events', 'disputes',
    'delivery_options', 'listing_views', 'swap_preferences', 'user_reports'
  ] LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS account_active ON public.%I', table_name);
      EXECUTE format(
        'CREATE POLICY account_active ON public.%I AS RESTRICTIVE FOR ALL USING (auth.uid() IS NULL OR zhelf_account_active(auth.uid()::text)) WITH CHECK (auth.uid() IS NULL OR zhelf_account_active(auth.uid()::text))',
        table_name
      );
    END IF;
  END LOOP;
END;
$policies$;