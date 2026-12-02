ALTER TABLE listings ADD COLUMN IF NOT EXISTS subcategory text NOT NULL DEFAULT '';
ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_subcategory_length;
ALTER TABLE listings ADD CONSTRAINT listings_subcategory_length CHECK (length(subcategory) <= 100);
CREATE INDEX IF NOT EXISTS listings_subcategory_idx ON listings (category, subcategory);