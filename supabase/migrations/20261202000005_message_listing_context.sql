ALTER TABLE messages ADD COLUMN IF NOT EXISTS listing_id text REFERENCES listings(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS messages_listing_idx ON messages (listing_id) WHERE listing_id IS NOT NULL;
DROP POLICY IF EXISTS messages_listing_context ON messages;
CREATE POLICY messages_listing_context ON messages AS RESTRICTIVE FOR INSERT WITH CHECK (
  listing_id IS NULL OR EXISTS (
    SELECT 1 FROM listings l WHERE l.id = messages.listing_id
      AND l.seller_id = messages.receiver_id AND l.status = 'Available' AND l.removed_at IS NULL
  )
);