ALTER TABLE categories ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

INSERT INTO categories (id, name, sort_order) VALUES
  ('shoes-accessories', 'Shoes & Accessories', 30),
  ('electronics', 'Electronics', 40),
  ('home-garden', 'Home & Garden', 50),
  ('toys-games', 'Toys & Games', 60),
  ('kids-baby', 'Kids & Baby', 70),
  ('sports-outdoors', 'Sports & Outdoors', 80),
  ('music-instruments', 'Music & Instruments', 90),
  ('beauty-personal-care', 'Beauty & Personal Care', 100),
  ('art-crafts', 'Art & Crafts', 110),
  ('movies-media', 'Movies & Media', 120),
  ('pet-supplies', 'Pet Supplies', 130),
  ('stationery-office', 'Stationery & Office', 140)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_category_check;
ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_category_fk;
ALTER TABLE listings ADD CONSTRAINT listings_category_fk FOREIGN KEY (category) REFERENCES categories(name);

CREATE OR REPLACE FUNCTION zhelf_is_admin(user_id text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles r JOIN users u ON u.id = r.user_id
    WHERE r.user_id = zhelf_is_admin.user_id AND r.role = 'admin'
      AND u.deleted_at IS NULL AND u.suspended_at IS NULL);
$$;

DROP POLICY IF EXISTS categories_moderate ON categories;
DROP POLICY IF EXISTS categories_admin ON categories;
CREATE POLICY categories_admin ON categories FOR ALL USING (zhelf_is_admin(auth.uid()::text))
  WITH CHECK (zhelf_is_admin(auth.uid()::text));

DO $privileges$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.categories FROM %I', api_role);
  END LOOP;
END;
$privileges$;

CREATE OR REPLACE FUNCTION zhelf_check_listing_category()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.category IS NOT DISTINCT FROM OLD.category THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM categories WHERE name = NEW.category AND active AND parent_id IS NULL) THEN
    RAISE EXCEPTION 'Listing category is unavailable';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_check_category ON listings;
CREATE TRIGGER listings_check_category BEFORE INSERT OR UPDATE OF category ON listings
  FOR EACH ROW EXECUTE FUNCTION zhelf_check_listing_category();