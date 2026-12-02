CREATE TABLE IF NOT EXISTS user_reports (
  id text PRIMARY KEY,
  reporter_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 100),
  details text NOT NULL DEFAULT '' CHECK (length(details) <= 4000),
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Resolved', 'Dismissed')),
  reviewed_by text REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reporter_id <> reported_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS user_reports_open_unique ON user_reports (reporter_id, reported_user_id) WHERE status = 'Open';
ALTER TABLE user_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_reports_insert ON user_reports;
CREATE POLICY user_reports_insert ON user_reports FOR INSERT WITH CHECK (
  reporter_id = auth.uid()::text AND reporter_id <> reported_user_id
  AND status = 'Open' AND reviewed_by IS NULL AND reviewed_at IS NULL
);
DROP POLICY IF EXISTS user_reports_select ON user_reports;
CREATE POLICY user_reports_select ON user_reports FOR SELECT USING (
  reporter_id = auth.uid()::text OR zhelf_is_moderator(auth.uid()::text)
);
DROP POLICY IF EXISTS user_reports_moderate ON user_reports;
CREATE POLICY user_reports_moderate ON user_reports FOR UPDATE USING (
  zhelf_is_moderator(auth.uid()::text)
) WITH CHECK (zhelf_is_moderator(auth.uid()::text));

DO $privileges$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.user_reports FROM %I', api_role);
  END LOOP;
END;
$privileges$;