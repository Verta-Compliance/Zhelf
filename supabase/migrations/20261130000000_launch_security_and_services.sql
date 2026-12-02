ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS country_code char(2),
  ADD COLUMN IF NOT EXISTS preferred_currency char(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS bio text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz;

ALTER TABLE listings
  ADD COLUMN IF NOT EXISTS country_code char(2),
  ADD COLUMN IF NOT EXISTS currency char(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS price_minor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_methods text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS removed_at timestamptz;

ALTER TABLE listings
  DROP CONSTRAINT IF EXISTS listings_currency_check;
ALTER TABLE listings
  ADD CONSTRAINT listings_currency_check CHECK (length(currency) = 3);

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_currency_check;
ALTER TABLE users
  ADD CONSTRAINT users_currency_check CHECK (length(preferred_currency) = 3);

DO $auth_fallback$
BEGIN
  IF to_regnamespace('auth') IS NULL THEN
    EXECUTE 'CREATE SCHEMA auth';
    EXECUTE 'CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$';
  END IF;
END;
$auth_fallback$;

CREATE TABLE IF NOT EXISTS categories (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  parent_id text REFERENCES categories(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'moderator', 'admin')),
  granted_by text REFERENCES users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  href text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx
  ON notifications (user_id, read_at) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  in_app boolean NOT NULL DEFAULT true,
  email boolean NOT NULL DEFAULT true,
  push boolean NOT NULL DEFAULT true,
  offers boolean NOT NULL DEFAULT true,
  messages boolean NOT NULL DEFAULT true,
  swaps boolean NOT NULL DEFAULT true,
  transactions boolean NOT NULL DEFAULT true,
  expo_push_token text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_distinct CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id text PRIMARY KEY,
  actor_id text REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id text PRIMARY KEY,
  transaction_id text NOT NULL UNIQUE REFERENCES transactions(id) ON DELETE RESTRICT,
  provider text NOT NULL,
  provider_payment_id text,
  status text NOT NULL CHECK (status IN ('RequiresAction', 'Pending', 'Paid', 'Failed', 'Refunded', 'Cancelled')),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL,
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS payment_events (
  id text PRIMARY KEY,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS disputes (
  id text PRIMARY KEY,
  transaction_id text NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  reporter_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'UnderReview', 'Resolved', 'Rejected')),
  resolved_by text REFERENCES users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS delivery_options (
  id text PRIMARY KEY,
  listing_id text NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('Collection', 'LocalDelivery', 'Shipping')),
  price_minor bigint NOT NULL DEFAULT 0,
  currency char(3) NOT NULL,
  details text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO categories (id, name, sort_order)
VALUES ('books', 'Books', 10), ('clothing', 'Clothing', 20)
ON CONFLICT (name) DO NOTHING;

CREATE OR REPLACE FUNCTION zhelf_is_moderator(user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_roles
    WHERE user_roles.user_id = zhelf_is_moderator.user_id
      AND role IN ('moderator', 'admin')
  );
$$;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE swaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE listing_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_options ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS users_select_public ON users;
CREATE POLICY users_select_public ON users FOR SELECT USING (deleted_at IS NULL);
DROP POLICY IF EXISTS users_update_self ON users;
CREATE POLICY users_update_self ON users FOR UPDATE USING (id = auth.uid()::text) WITH CHECK (id = auth.uid()::text);

DROP POLICY IF EXISTS listings_select_available ON listings;
CREATE POLICY listings_select_available ON listings FOR SELECT USING (removed_at IS NULL);
DROP POLICY IF EXISTS listings_insert_owner ON listings;
CREATE POLICY listings_insert_owner ON listings FOR INSERT WITH CHECK (seller_id = auth.uid()::text);
DROP POLICY IF EXISTS listings_update_owner ON listings;
CREATE POLICY listings_update_owner ON listings FOR UPDATE USING (seller_id = auth.uid()::text) WITH CHECK (seller_id = auth.uid()::text);
DROP POLICY IF EXISTS listings_delete_owner ON listings;
CREATE POLICY listings_delete_owner ON listings FOR DELETE USING (seller_id = auth.uid()::text);

DROP POLICY IF EXISTS conversations_select_participant ON conversations;
CREATE POLICY conversations_select_participant ON conversations FOR SELECT USING (
  participant_one_id = auth.uid()::text OR participant_two_id = auth.uid()::text
);
DROP POLICY IF EXISTS conversations_insert_participant ON conversations;
CREATE POLICY conversations_insert_participant ON conversations FOR INSERT WITH CHECK (
  participant_one_id = auth.uid()::text OR participant_two_id = auth.uid()::text
);

DROP POLICY IF EXISTS messages_select_participant ON messages;
CREATE POLICY messages_select_participant ON messages FOR SELECT USING (
  sender_id = auth.uid()::text OR receiver_id = auth.uid()::text
);
DROP POLICY IF EXISTS messages_insert_sender ON messages;
CREATE POLICY messages_insert_sender ON messages FOR INSERT WITH CHECK (
  sender_id = auth.uid()::text AND receiver_id <> auth.uid()::text
);

DROP POLICY IF EXISTS offers_select_participant ON offers;
CREATE POLICY offers_select_participant ON offers FOR SELECT USING (
  buyer_id = auth.uid()::text OR EXISTS (
    SELECT 1 FROM listings l WHERE l.id = offers.listing_id AND l.seller_id = auth.uid()::text
  )
);
DROP POLICY IF EXISTS offers_insert_buyer ON offers;
CREATE POLICY offers_insert_buyer ON offers FOR INSERT WITH CHECK (buyer_id = auth.uid()::text);

DROP POLICY IF EXISTS transactions_select_participant ON transactions;
CREATE POLICY transactions_select_participant ON transactions FOR SELECT USING (
  buyer_id = auth.uid()::text OR seller_id = auth.uid()::text
);

DROP POLICY IF EXISTS swaps_select_participant ON swaps;
CREATE POLICY swaps_select_participant ON swaps FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM transactions t
    WHERE t.id = swaps.transaction_id
      AND (t.buyer_id = auth.uid()::text OR t.seller_id = auth.uid()::text)
  )
);

DROP POLICY IF EXISTS reviews_select_all ON reviews;
CREATE POLICY reviews_select_all ON reviews FOR SELECT USING (true);
DROP POLICY IF EXISTS reviews_insert_participant ON reviews;
CREATE POLICY reviews_insert_participant ON reviews FOR INSERT WITH CHECK (
  reviewer_id = auth.uid()::text
  AND EXISTS (
    SELECT 1 FROM transactions t
    WHERE t.id = transaction_id
      AND t.status = 'Completed'
      AND (t.buyer_id = auth.uid()::text OR t.seller_id = auth.uid()::text)
  )
);

DROP POLICY IF EXISTS saved_select_self ON saved_listings;
CREATE POLICY saved_select_self ON saved_listings FOR SELECT USING (user_id = auth.uid()::text);
DROP POLICY IF EXISTS saved_insert_self ON saved_listings;
CREATE POLICY saved_insert_self ON saved_listings FOR INSERT WITH CHECK (user_id = auth.uid()::text);
DROP POLICY IF EXISTS saved_delete_self ON saved_listings;
CREATE POLICY saved_delete_self ON saved_listings FOR DELETE USING (user_id = auth.uid()::text);

DROP POLICY IF EXISTS reports_select_moderator ON listing_reports;
CREATE POLICY reports_select_moderator ON listing_reports FOR SELECT USING (
  zhelf_is_moderator(auth.uid()::text)
);
DROP POLICY IF EXISTS reports_insert_reporter ON listing_reports;
CREATE POLICY reports_insert_reporter ON listing_reports FOR INSERT WITH CHECK (
  reporter_id = auth.uid()::text
);
DROP POLICY IF EXISTS reports_update_moderator ON listing_reports;
CREATE POLICY reports_update_moderator ON listing_reports FOR UPDATE USING (
  zhelf_is_moderator(auth.uid()::text)
);

DROP POLICY IF EXISTS categories_select_all ON categories;
CREATE POLICY categories_select_all ON categories FOR SELECT USING (active = true);
DROP POLICY IF EXISTS categories_moderate ON categories;
CREATE POLICY categories_moderate ON categories FOR ALL USING (
  zhelf_is_moderator(auth.uid()::text)
) WITH CHECK (zhelf_is_moderator(auth.uid()::text));

DROP POLICY IF EXISTS roles_select_moderator ON user_roles;
CREATE POLICY roles_select_moderator ON user_roles FOR SELECT USING (
  zhelf_is_moderator(auth.uid()::text)
);

DROP POLICY IF EXISTS notifications_self ON notifications;
CREATE POLICY notifications_self ON notifications FOR ALL USING (
  user_id = auth.uid()::text
) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS notification_preferences_self ON notification_preferences;
CREATE POLICY notification_preferences_self ON notification_preferences FOR ALL USING (
  user_id = auth.uid()::text
) WITH CHECK (user_id = auth.uid()::text);

DROP POLICY IF EXISTS blocks_self ON user_blocks;
CREATE POLICY blocks_self ON user_blocks FOR ALL USING (
  blocker_id = auth.uid()::text
) WITH CHECK (blocker_id = auth.uid()::text);

DROP POLICY IF EXISTS audit_moderator ON audit_logs;
CREATE POLICY audit_moderator ON audit_logs FOR SELECT USING (
  zhelf_is_moderator(auth.uid()::text)
);

DROP POLICY IF EXISTS payments_participant ON payments;
CREATE POLICY payments_participant ON payments FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM transactions t
    WHERE t.id = payments.transaction_id
      AND (t.buyer_id = auth.uid()::text OR t.seller_id = auth.uid()::text)
  )
);

DROP POLICY IF EXISTS payment_events_moderator ON payment_events;
CREATE POLICY payment_events_moderator ON payment_events FOR SELECT USING (
  zhelf_is_moderator(auth.uid()::text)
);

DROP POLICY IF EXISTS disputes_participant ON disputes;
CREATE POLICY disputes_participant ON disputes FOR SELECT USING (
  reporter_id = auth.uid()::text OR EXISTS (
    SELECT 1 FROM transactions t
    WHERE t.id = disputes.transaction_id
      AND (t.buyer_id = auth.uid()::text OR t.seller_id = auth.uid()::text)
  )
);
DROP POLICY IF EXISTS disputes_insert_reporter ON disputes;
CREATE POLICY disputes_insert_reporter ON disputes FOR INSERT WITH CHECK (
  reporter_id = auth.uid()::text
);
DROP POLICY IF EXISTS disputes_moderator ON disputes;
CREATE POLICY disputes_moderator ON disputes FOR ALL USING (
  zhelf_is_moderator(auth.uid()::text)
) WITH CHECK (zhelf_is_moderator(auth.uid()::text));

DROP POLICY IF EXISTS delivery_select_all ON delivery_options;
CREATE POLICY delivery_select_all ON delivery_options FOR SELECT USING (true);
DROP POLICY IF EXISTS delivery_owner ON delivery_options;
CREATE POLICY delivery_owner ON delivery_options FOR ALL USING (
  EXISTS (SELECT 1 FROM listings l WHERE l.id = delivery_options.listing_id AND l.seller_id = auth.uid()::text)
) WITH CHECK (
  EXISTS (SELECT 1 FROM listings l WHERE l.id = delivery_options.listing_id AND l.seller_id = auth.uid()::text)
);