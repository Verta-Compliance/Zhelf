CREATE TABLE listing_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id text NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  viewer_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX listing_views_viewer_created_idx ON listing_views (viewer_id, created_at DESC);
CREATE INDEX listing_views_listing_created_idx ON listing_views (listing_id, created_at DESC);

ALTER TABLE listing_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY listing_views_select_self ON listing_views FOR SELECT USING (viewer_id = auth.uid()::text);
CREATE POLICY listing_views_insert_self ON listing_views FOR INSERT WITH CHECK (
  viewer_id = auth.uid()::text AND EXISTS (
    SELECT 1 FROM listings WHERE listings.id = listing_id AND listings.removed_at IS NULL
  )
);
CREATE POLICY listing_views_delete_self ON listing_views FOR DELETE USING (viewer_id = auth.uid()::text);

CREATE TABLE swap_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id text NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, category_id)
);

CREATE INDEX swap_preferences_category_idx ON swap_preferences (category_id) WHERE active;

ALTER TABLE swap_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY swap_preferences_self ON swap_preferences FOR ALL USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);

CREATE FUNCTION zhelf_touch_swap_preference()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER swap_preferences_touch_updated_at
  BEFORE UPDATE ON swap_preferences
  FOR EACH ROW EXECUTE FUNCTION zhelf_touch_swap_preference();

DO $privileges$
DECLARE
  api_role text;
BEGIN
  REVOKE ALL ON listing_views, swap_preferences FROM PUBLIC;
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.listing_views, public.swap_preferences FROM %I', api_role);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, DELETE ON listing_views TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON swap_preferences TO authenticated;
  END IF;
END;
$privileges$;