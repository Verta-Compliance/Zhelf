ALTER TABLE listings
  DROP CONSTRAINT IF EXISTS listings_status_check;
ALTER TABLE listings
  ADD CONSTRAINT listings_status_check
  CHECK (status IN ('Available', 'Reserved', 'Sold', 'Inactive'));

ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS counter_of text REFERENCES offers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

ALTER TABLE offers
  DROP CONSTRAINT IF EXISTS offers_offer_type_check;
ALTER TABLE offers
  ADD CONSTRAINT offers_offer_type_check
  CHECK (offer_type IN ('Purchase', 'Swap', 'Give'));

ALTER TABLE offers
  DROP CONSTRAINT IF EXISTS offers_kind_details;
ALTER TABLE offers
  ADD CONSTRAINT offers_kind_details CHECK (
    (offer_type = 'Purchase' AND amount IS NOT NULL AND amount > 0 AND swap_listing_id IS NULL)
    OR
    (offer_type = 'Swap' AND swap_listing_id IS NOT NULL AND swap_listing_id <> listing_id AND amount IS NULL)
    OR
    (offer_type = 'Give' AND amount IS NULL AND swap_listing_id IS NULL)
  );

ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS buyer_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS seller_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancellation_reason text;

ALTER TABLE transactions
  DROP CONSTRAINT IF EXISTS transactions_transaction_type_check;
ALTER TABLE transactions
  ADD CONSTRAINT transactions_transaction_type_check
  CHECK (transaction_type IN ('Purchase', 'Swap', 'Give'));

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS read_at timestamptz;

CREATE INDEX IF NOT EXISTS messages_unread_idx
  ON messages (receiver_id, conversation_id, read_at)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS offers_expiry_idx
  ON offers (expires_at, status)
  WHERE status = 'Pending';

CREATE OR REPLACE FUNCTION expire_zhelf_offers()
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  expired_count integer;
BEGIN
  UPDATE offers
  SET status = 'Expired', updated_at = now()
  WHERE status = 'Pending'
    AND expires_at IS NOT NULL
    AND expires_at <= now();
  GET DIAGNOSTICS expired_count = ROW_COUNT;
  RETURN expired_count;
END;
$$;

UPDATE offers
SET expires_at = COALESCE(expires_at, created_at + interval '7 days')
WHERE status = 'Pending';