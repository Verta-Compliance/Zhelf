DROP POLICY IF EXISTS users_select_public ON users;
CREATE POLICY users_select_self ON users FOR SELECT USING (id = auth.uid()::text);

DROP POLICY IF EXISTS listings_insert_owner ON listings;
CREATE POLICY listings_insert_owner ON listings FOR INSERT WITH CHECK (
  seller_id = auth.uid()::text AND removed_at IS NULL AND status IN ('Available', 'Inactive')
);

DROP POLICY IF EXISTS listings_update_owner ON listings;
CREATE POLICY listings_update_owner ON listings FOR UPDATE USING (
  seller_id = auth.uid()::text AND removed_at IS NULL AND status IN ('Available', 'Inactive')
) WITH CHECK (
  seller_id = auth.uid()::text AND removed_at IS NULL AND status IN ('Available', 'Inactive')
);

CREATE OR REPLACE FUNCTION zhelf_message_recipient_unblocked(recipient_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM user_blocks b
    WHERE (b.blocker_id = auth.uid()::text AND b.blocked_id = recipient_id)
       OR (b.blocker_id = recipient_id AND b.blocked_id = auth.uid()::text)
  );
$$;

DROP POLICY IF EXISTS messages_select_participant ON messages;
CREATE POLICY messages_select_participant ON messages FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM conversations c
    WHERE c.id = messages.conversation_id
      AND (c.participant_one_id = auth.uid()::text OR c.participant_two_id = auth.uid()::text)
  )
);

DROP POLICY IF EXISTS messages_insert_sender ON messages;
CREATE POLICY messages_insert_sender ON messages FOR INSERT WITH CHECK (
  sender_id = auth.uid()::text AND EXISTS (
    SELECT 1 FROM conversations c
    WHERE c.id = messages.conversation_id
      AND ((c.participant_one_id = sender_id AND c.participant_two_id = receiver_id)
        OR (c.participant_two_id = sender_id AND c.participant_one_id = receiver_id))
  )
  AND zhelf_message_recipient_unblocked(receiver_id)
);

DROP POLICY IF EXISTS reviews_insert_participant ON reviews;
CREATE POLICY reviews_insert_participant ON reviews FOR INSERT WITH CHECK (
  reviewer_id = auth.uid()::text AND EXISTS (
    SELECT 1 FROM transactions t
    WHERE t.id = transaction_id AND t.status = 'Completed'
      AND ((t.buyer_id = reviewer_id AND t.seller_id = reviewee_id)
        OR (t.seller_id = reviewer_id AND t.buyer_id = reviewee_id))
  )
);

DROP POLICY IF EXISTS disputes_insert_reporter ON disputes;
CREATE POLICY disputes_insert_reporter ON disputes FOR INSERT WITH CHECK (
  reporter_id = auth.uid()::text AND status = 'Open'
  AND resolved_by IS NULL AND resolved_at IS NULL
  AND EXISTS (
    SELECT 1 FROM transactions t WHERE t.id = transaction_id
      AND (t.buyer_id = auth.uid()::text OR t.seller_id = auth.uid()::text)
  )
);

DROP POLICY IF EXISTS reports_insert_reporter ON listing_reports;
CREATE POLICY reports_insert_reporter ON listing_reports FOR INSERT WITH CHECK (
  reporter_id = auth.uid()::text AND status = 'Open'
  AND reviewed_by IS NULL AND reviewed_at IS NULL
);

DROP POLICY IF EXISTS notifications_self ON notifications;
CREATE POLICY notifications_select_self ON notifications FOR SELECT USING (user_id = auth.uid()::text);
CREATE POLICY notifications_update_self ON notifications FOR UPDATE USING (user_id = auth.uid()::text)
  WITH CHECK (user_id = auth.uid()::text);
CREATE POLICY notifications_delete_self ON notifications FOR DELETE USING (user_id = auth.uid()::text);

REVOKE UPDATE ON users FROM PUBLIC;
DO $privileges$
DECLARE
  api_role text;
  table_name text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    FOR table_name IN
      SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    LOOP
      EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM %I', table_name, api_role);
    END LOOP;
    EXECUTE format('REVOKE ALL ON TABLE public.schema_migrations FROM %I', api_role);
  END LOOP;
  REVOKE ALL ON TABLE public.schema_migrations FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE UPDATE ON users FROM anon;
    REVOKE INSERT ON offers FROM anon;
    REVOKE ALL ON payment_events FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE UPDATE ON users FROM authenticated;
    GRANT UPDATE (name, avatar, location, bio, country_code, preferred_currency) ON users TO authenticated;
    REVOKE INSERT ON offers FROM authenticated;
    REVOKE ALL ON payment_events FROM authenticated;
    REVOKE UPDATE ON notifications FROM authenticated;
    GRANT UPDATE (read_at) ON notifications TO authenticated;
  END IF;
END;
$privileges$;