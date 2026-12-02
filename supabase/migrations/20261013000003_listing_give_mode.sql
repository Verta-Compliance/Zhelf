ALTER TABLE listings
  DROP CONSTRAINT IF EXISTS listings_trade_mode_check;

ALTER TABLE listings
  ADD CONSTRAINT listings_trade_mode_check
  CHECK (trade_mode IN ('Sell', 'Swap', 'Sell or swap', 'Give'));