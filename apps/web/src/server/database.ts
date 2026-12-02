import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { sendExpoPush, sendResendEmail } from '../lib/integrations';
import { LISTING_CATEGORIES } from '../categories';
import { distanceKm, normalizeCoordinates } from '../lib/geo';
import { searchPlaces } from '../lib/mapbox';
import type {
  Listing,
  ListingCategory,
  ListingCondition,
  ListingStatus,
  ListingTradeMode,
  ListingReport,
  ListingReportReason,
  ListingReportStatus,
  MessageConversation,
  ConversationMessage,
  MarketplaceOffer,
  MarketplaceTransaction,
  MessageThread,
  OfferType,
  OfferStatus,
  User,
  DeliveryMethod,
} from '@zhelf/shared';

for (const envPath of [
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '..', '.env'),
  resolve(process.cwd(), '..', '..', '.env'),
]) {
  try {
    process.loadEnvFile(envPath);
  } catch {
    // Ignore missing env files.
  }
}

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    'DATABASE_URL is not set. Configure a valid PostgreSQL connection string in the current environment.',
  );
}

const pool = new Pool({
  connectionString,
  max: 5,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

function toNumber(value: unknown): number {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function normalizeImages(images: unknown): string[] {
  if (Array.isArray(images)) {
    return images.map((image) => String(image));
  }

  if (typeof images === 'string') {
    try {
      const parsed = JSON.parse(images) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((image) => String(image));
      }
    } catch {
      return [];
    }
  }

  return [];
}

function sellerFromRow(
  row: Partial<User> & { listings?: number | string | null },
  revealLocation = false,
): User {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    avatar: String(row.avatar ?? ''),
    rating: toNumber(row.rating),
    listings: toNumber(row.listings),
    location: revealLocation ? String(row.location ?? '') : '',
    bio: String(row.bio ?? ''),
  };
}

function mapListing(
  row: Record<string, unknown>,
  revealLocation = false,
): Listing {
  const sellerValue = row.seller as Record<string, unknown> | undefined;
  const seller = sellerFromRow(
    (sellerValue ?? {}) as Partial<User> & {
      listings?: number | string | null;
    },
  );

  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    price: toNumber(row.price),
    category: String(row.category ?? 'Books') as ListingCategory,
    subcategory: String(row.subcategory ?? ''),
    condition: String(row.condition ?? 'Good') as ListingCondition,
    tradeMode: String(row.trade_mode ?? 'Sell') as ListingTradeMode,
    swapWanted: String(row.swap_wanted ?? ''),
    deliveryMethods: Array.isArray(row.delivery_methods)
      ? (row.delivery_methods as DeliveryMethod[])
      : [],
    status: String(row.status ?? 'Available') as ListingStatus,
    description: String(row.description ?? ''),
    location: revealLocation
      ? String(row.location ?? '')
      : String(row.public_location || 'Approximate location'),
    latitude:
      row.latitude === null || row.latitude === undefined
        ? null
        : (normalizeCoordinates(row.latitude, row.longitude)?.latitude ?? null),
    longitude:
      row.longitude === null || row.longitude === undefined
        ? null
        : (normalizeCoordinates(row.latitude, row.longitude)?.longitude ??
          null),
    images: normalizeImages(row.images),
    seller,
    createdAt: row.created_at
      ? new Date(String(row.created_at)).toISOString()
      : new Date().toISOString(),
  };
}

export async function checkDatabase(): Promise<void> {
  const result = await pool.query('SELECT 1 AS ok');
  if (!result.rowCount || !result.rows[0]?.ok) {
    throw new Error('Database unavailable.');
  }
}

export async function getListings(): Promise<Listing[]> {
  const { rows } = await pool.query(
    `
      SELECT
        l.id,
        l.title,
        l.price,
        l.category,
        COALESCE(to_jsonb(l)->>'subcategory', '') AS subcategory,
        l.condition,
        l.trade_mode,
        l.swap_wanted,
        l.delivery_methods,
        l.status,
        l.description,
        l.location,
        COALESCE(to_jsonb(l)->>'public_location', '') AS public_location,
        l.latitude,
        l.longitude,
        l.images,
        l.created_at,
        json_build_object(
          'id', u.id,
          'name', u.name,
          'avatar', u.avatar,
          'rating', u.rating,
          'listings', COALESCE(seller_counts.total_listings, 0),
          'location', u.location,
          'bio', u.bio
        ) AS seller
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN (
        SELECT seller_id, COUNT(*)::int AS total_listings
        FROM listings
        WHERE status <> 'Inactive'
        GROUP BY seller_id
      ) seller_counts ON seller_counts.seller_id = u.id
      WHERE l.status = 'Available' AND l.removed_at IS NULL
        AND u.deleted_at IS NULL AND u.suspended_at IS NULL
      ORDER BY l.created_at DESC
    `,
  );

  return rows.map((row) => mapListing(row));
}

export async function getListing(
  id: string,
  viewerId?: string,
): Promise<Listing | null> {
  const { rows } = await pool.query(
    `
      SELECT
        l.id,
        l.title,
        l.price,
        l.category,
        COALESCE(to_jsonb(l)->>'subcategory', '') AS subcategory,
        l.condition,
        l.trade_mode,
        l.swap_wanted,
        l.delivery_methods,
        l.status,
        l.description,
        l.location,
        COALESCE(to_jsonb(l)->>'public_location', '') AS public_location,
        l.latitude,
        l.longitude,
        l.images,
        l.created_at,
        json_build_object(
          'id', u.id,
          'name', u.name,
          'avatar', u.avatar,
          'rating', u.rating,
          'listings', COALESCE(seller_counts.total_listings, 0),
          'location', u.location,
          'bio', u.bio
        ) AS seller
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN (
        SELECT seller_id, COUNT(*)::int AS total_listings
        FROM listings
        GROUP BY seller_id
      ) seller_counts ON seller_counts.seller_id = u.id
      WHERE l.id = $1 AND l.removed_at IS NULL
        AND u.deleted_at IS NULL AND u.suspended_at IS NULL
    `,
    [id],
  );

  return rows[0]
    ? mapListing(rows[0], viewerId != null && rows[0].seller?.id === viewerId)
    : null;
}

export async function getListingsByIds(ids: string[]): Promise<Listing[]> {
  if (!ids.length) return [];

  const { rows } = await pool.query(
    `
      SELECT
        l.id,
        l.title,
        l.price,
        l.category,
        COALESCE(to_jsonb(l)->>'subcategory', '') AS subcategory,
        l.condition,
        l.trade_mode,
        l.swap_wanted,
        l.delivery_methods,
        l.status,
        l.description,
        l.location,
        COALESCE(to_jsonb(l)->>'public_location', '') AS public_location,
        l.latitude,
        l.longitude,
        l.images,
        l.created_at,
        json_build_object(
          'id', u.id,
          'name', u.name,
          'avatar', u.avatar,
          'rating', u.rating,
          'listings', COALESCE(seller_counts.total_listings, 0),
          'location', u.location,
          'bio', u.bio
        ) AS seller
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN (
        SELECT seller_id, COUNT(*)::int AS total_listings
        FROM listings
        GROUP BY seller_id
      ) seller_counts ON seller_counts.seller_id = u.id
      WHERE l.id = ANY($1::text[]) AND l.status = 'Available'
        AND l.removed_at IS NULL AND u.deleted_at IS NULL AND u.suspended_at IS NULL
    `,
    [ids.slice(0, 1000)],
  );

  // Keep the caller's order (the search ranking).
  const byId = new Map(rows.map((row) => [String(row.id), mapListing(row)]));
  return ids.flatMap((id) => {
    const listing = byId.get(id);
    return listing ? [listing] : [];
  });
}

export async function getTransactionListingIds(
  transactionId: string,
): Promise<string[]> {
  const { rows } = await pool.query(
    `SELECT listing_id AS id FROM transactions WHERE id = $1
     UNION
     SELECT offered_listing_id FROM swaps WHERE transaction_id = $1`,
    [transactionId],
  );

  return rows.map((row) => String(row.id));
}

export async function getUser(
  id: string,
  revealLocation = false,
): Promise<User | null> {
  const { rows } = await pool.query(
    `
      SELECT
        u.id,
        u.name,
        u.avatar,
        u.rating,
        u.location,
        u.bio,
        COUNT(l.id)::int AS listings
      FROM users u
      LEFT JOIN listings l ON l.seller_id = u.id
      WHERE u.id = $1 AND u.deleted_at IS NULL AND u.suspended_at IS NULL
      GROUP BY u.id
    `,
    [id],
  );

  if (!rows[0]) {
    return null;
  }

  return sellerFromRow(rows[0], revealLocation);
}

export async function getPublicProfile(id: string) {
  const user = await getUser(id);
  if (!user) return null;
  const [activity, reviews, listings] = await Promise.all([
    pool.query(
      `SELECT u.created_at, u.country_code,
      COUNT(t.id) FILTER (WHERE t.seller_id = u.id AND t.transaction_type = 'Purchase')::int AS sold,
      COUNT(t.id) FILTER (WHERE t.seller_id = u.id AND t.transaction_type = 'Give')::int AS given,
      COUNT(t.id) FILTER (WHERE t.transaction_type = 'Swap')::int AS swaps
      FROM users u LEFT JOIN transactions t ON (t.seller_id = u.id OR t.buyer_id = u.id) AND t.status = 'Completed'
      WHERE u.id = $1 GROUP BY u.id`,
      [id],
    ),
    pool.query(
      `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS reviewer
      FROM reviews r JOIN users u ON u.id = r.reviewer_id
      WHERE r.reviewee_id = $1 ORDER BY r.created_at DESC LIMIT 50`,
      [id],
    ),
    getUserListings(id, true),
  ]);
  return { user, activity: activity.rows[0], reviews: reviews.rows, listings };
}

export async function ensureUserProfile(input: {
  id: string;
  email?: string | null;
  name?: string | null;
}): Promise<void> {
  const metadataName = input.name?.trim();
  const emailName = input.email?.split('@')[0]?.trim();
  const name = metadataName || emailName || 'Community member';

  await pool.query(
    `INSERT INTO users (id, name, avatar, rating, location, bio, email)
     VALUES ($1, $2, '', 0, '', '', $3)
     ON CONFLICT (id) DO UPDATE
     SET name = CASE
       WHEN users.name IN ('Local seller', 'Community member', 'Deleted member') THEN EXCLUDED.name
       ELSE users.name
     END,
     email = COALESCE(EXCLUDED.email, users.email)`,
    [input.id, name, input.email ?? null],
  );
}

export async function getUserListings(
  id: string,
  publicOnly = false,
): Promise<Listing[]> {
  const { rows } = await pool.query(
    `
      SELECT
        l.id,
        l.title,
        l.price,
        l.category,
        COALESCE(to_jsonb(l)->>'subcategory', '') AS subcategory,
        l.condition,
        l.trade_mode,
        l.swap_wanted,
        l.delivery_methods,
        l.status,
        l.description,
        l.location,
        COALESCE(to_jsonb(l)->>'public_location', '') AS public_location,
        l.latitude,
        l.longitude,
        l.images,
        l.created_at,
        json_build_object(
          'id', u.id,
          'name', u.name,
          'avatar', u.avatar,
          'rating', u.rating,
          'listings', COALESCE(seller_counts.total_listings, 0),
          'location', u.location,
          'bio', u.bio
        ) AS seller
      FROM listings l
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN (
        SELECT seller_id, COUNT(*)::int AS total_listings
        FROM listings
        GROUP BY seller_id
      ) seller_counts ON seller_counts.seller_id = u.id
      WHERE l.seller_id = $1
        AND (NOT $2::boolean OR (l.status <> 'Inactive' AND l.removed_at IS NULL))
      ORDER BY l.created_at DESC
    `,
    [id, publicOnly],
  );

  return rows.map((row) => mapListing(row, !publicOnly));
}

export async function getSavedListingIds(userId: string): Promise<string[]> {
  const { rows } = await pool.query(
    'SELECT listing_id FROM saved_listings WHERE user_id = $1 ORDER BY created_at DESC',
    [userId],
  );

  return rows.map((row) => String(row.listing_id));
}

export async function recordListingView(
  listingId: string,
  userId: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO listing_views (listing_id, viewer_id)
    SELECT l.id, $2 FROM listings l WHERE l.id = $1 AND l.status = 'Available'
      AND l.removed_at IS NULL AND l.seller_id <> $2
      AND NOT EXISTS (SELECT 1 FROM listing_views v WHERE v.listing_id = l.id AND v.viewer_id = $2 AND v.created_at > now() - interval '1 day')`,
    [listingId, userId],
  );
}

export async function getDiscoverySignals(userId?: string) {
  const [featured, popular, interests] = await Promise.all([
    pool.query(
      `SELECT id FROM listings WHERE to_jsonb(listings)->>'featured' = 'true' AND status = 'Available' AND removed_at IS NULL ORDER BY created_at DESC LIMIT 12`,
    ),
    pool.query(
      `SELECT listing_id, COUNT(DISTINCT viewer_id)::int AS views FROM listing_views WHERE created_at > now() - interval '30 days' GROUP BY listing_id ORDER BY views DESC LIMIT 30`,
    ),
    userId
      ? pool.query(
          `SELECT l.category, COUNT(*)::int AS views FROM listing_views v JOIN listings l ON l.id = v.listing_id WHERE v.viewer_id = $1 GROUP BY l.category ORDER BY views DESC LIMIT 5`,
          [userId],
        )
      : Promise.resolve({ rows: [] }),
  ]);
  return {
    featured: featured.rows.map((row) => String(row.id)),
    popular: popular.rows.map((row) => String(row.listing_id)),
    interests: interests.rows.map((row) => String(row.category)),
  };
}

export async function getSavedListings(userId: string): Promise<Listing[]> {
  const { rows } = await pool.query(
    `
      SELECT
        l.id,
        l.title,
        l.price,
        l.category,
        COALESCE(to_jsonb(l)->>'subcategory', '') AS subcategory,
        l.condition,
        l.trade_mode,
        l.swap_wanted,
        l.delivery_methods,
        l.status,
        l.description,
        l.location,
        COALESCE(to_jsonb(l)->>'public_location', '') AS public_location,
        l.latitude,
        l.longitude,
        l.images,
        l.created_at,
        json_build_object(
          'id', u.id,
          'name', u.name,
          'avatar', u.avatar,
          'rating', u.rating,
          'listings', COALESCE(seller_counts.total_listings, 0),
          'location', u.location,
          'bio', u.bio
        ) AS seller
      FROM saved_listings saved
      JOIN listings l ON l.id = saved.listing_id
      JOIN users u ON u.id = l.seller_id
      LEFT JOIN (
        SELECT seller_id, COUNT(*)::int AS total_listings
        FROM listings
        GROUP BY seller_id
      ) seller_counts ON seller_counts.seller_id = u.id
      WHERE saved.user_id = $1
      ORDER BY saved.created_at DESC
    `,
    [userId],
  );

  return rows.map((row) => mapListing(row));
}

export async function saveListing(
  userId: string,
  listingId: string,
): Promise<boolean> {
  const inserted = await pool.query(
    `INSERT INTO saved_listings (user_id, listing_id)
     SELECT $1, id FROM listings WHERE id = $2
     ON CONFLICT (user_id, listing_id) DO NOTHING
     RETURNING listing_id`,
    [userId, listingId],
  );

  if (inserted.rowCount) {
    return true;
  }

  const existingListing = await pool.query(
    'SELECT 1 FROM listings WHERE id = $1',
    [listingId],
  );
  return Boolean(existingListing.rowCount);
}

export async function unsaveListing(
  userId: string,
  listingId: string,
): Promise<void> {
  await pool.query(
    'DELETE FROM saved_listings WHERE user_id = $1 AND listing_id = $2',
    [userId, listingId],
  );
}

export async function createListing(input: {
  title: string;
  price: number;
  category: ListingCategory;
  subcategory?: string;
  condition: ListingCondition;
  tradeMode?: ListingTradeMode;
  swapWanted?: string;
  deliveryMethods?: DeliveryMethod[];
  description: string;
  images: string[];
  location: string;
  latitude?: number | null;
  longitude?: number | null;
  sellerId?: string;
}): Promise<{ id: string; status: ListingStatus }> {
  const sellerId = input.sellerId ?? '00000000-0000-0000-0000-000000000001';
  const listingId = randomUUID();
  const hasSubcategory = await listingSubcategoryAvailable();
  const hasPublicLocation = await listingPublicLocationAvailable();
  const publicLocation = hasPublicLocation
    ? await verifiedPublicLocation(
        input.location,
        input.latitude,
        input.longitude,
      )
    : '';
  if (!hasSubcategory && input.subcategory)
    throw new Error(
      'Subcategories are unavailable until the database migration is applied.',
    );

  await pool.query(
    `INSERT INTO users (id, name, avatar, rating, location, bio)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO NOTHING`,
    [
      sellerId,
      'Local seller',
      '',
      4.7,
      input.location || 'Manchester',
      'Community seller',
    ],
  );

  const { rows } = await pool.query(
    `INSERT INTO listings (id, seller_id, title, price, price_minor, currency, category, condition, trade_mode, swap_wanted, status, description, location, images, latitude, longitude, delivery_methods${hasSubcategory ? ', subcategory' : ''}${hasPublicLocation ? ', public_location' : ''})
     VALUES ($1, $2, $3, $4, $15, 'USD', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $16${hasSubcategory ? ', $17' : ''}${hasPublicLocation ? (hasSubcategory ? ', $18' : ', $17') : ''})
     RETURNING id, status`,
    [
      listingId,
      sellerId,
      input.title.trim(),
      Number(input.price),
      input.category,
      input.condition,
      input.tradeMode ?? 'Sell',
      input.swapWanted?.trim() ?? '',
      'Available',
      input.description.trim(),
      input.location.trim(),
      JSON.stringify(input.images),
      input.latitude ?? null,
      input.longitude ?? null,
      Math.round(Number(input.price) * 100),
      input.deliveryMethods ?? [],
      ...(hasSubcategory ? [input.subcategory?.trim() ?? ''] : []),
      ...(hasPublicLocation ? [publicLocation] : []),
    ],
  );

  const created = rows[0];
  return {
    id: String(created.id),
    status: created.status as ListingStatus,
  };
}

export async function updateListing(
  id: string,
  sellerId: string,
  input: {
    title: string;
    price: number;
    category: ListingCategory;
    subcategory?: string;
    condition: ListingCondition;
    tradeMode: ListingTradeMode;
    swapWanted: string;
    deliveryMethods?: DeliveryMethod[];
    description: string;
    images: string[];
    location: string;
    latitude?: number | null;
    longitude?: number | null;
  },
): Promise<boolean> {
  const hasSubcategory = await listingSubcategoryAvailable();
  const hasPublicLocation = await listingPublicLocationAvailable();
  const publicLocation = hasPublicLocation
    ? await verifiedPublicLocation(
        input.location,
        input.latitude,
        input.longitude,
      )
    : '';
  if (!hasSubcategory && input.subcategory)
    throw new Error(
      'Subcategories are unavailable until the database migration is applied.',
    );
  const result = await pool.query(
    `UPDATE listings
     SET title = $3, price = $4, price_minor = $14, category = $5, condition = $6,
         trade_mode = $7, swap_wanted = $8, description = $9,
         images = $10, location = $11, latitude = $12, longitude = $13, delivery_methods = $15${hasSubcategory ? ', subcategory = $16' : ''}${hasPublicLocation ? (hasSubcategory ? ', public_location = $17' : ', public_location = $16') : ''}
    WHERE id = $1 AND seller_id = $2 AND status IN ('Available', 'Inactive') AND removed_at IS NULL
     RETURNING id`,
    [
      id,
      sellerId,
      input.title.trim(),
      input.price,
      input.category,
      input.condition,
      input.tradeMode,
      input.swapWanted.trim(),
      input.description.trim(),
      JSON.stringify(input.images),
      input.location.trim(),
      input.latitude ?? null,
      input.longitude ?? null,
      Math.round(Number(input.price) * 100),
      input.deliveryMethods ?? [],
      ...(hasSubcategory ? [input.subcategory?.trim() ?? ''] : []),
      ...(hasPublicLocation ? [publicLocation] : []),
    ],
  );

  return Boolean(result.rowCount);
}

async function listingSubcategoryAvailable(): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'listings' AND column_name = 'subcategory') AS available`,
  );
  return Boolean(rows[0]?.available);
}

async function listingPublicLocationAvailable(): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'listings' AND column_name = 'public_location') AS available`,
  );
  return Boolean(rows[0]?.available);
}

async function verifiedPublicLocation(
  location: string,
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): Promise<string> {
  const point = normalizeCoordinates(latitude, longitude);
  if (!point || !location.trim()) return '';
  try {
    const places = await searchPlaces(
      location.trim(),
      AbortSignal.timeout(2500),
    );
    const match = places.find(
      (place) =>
        place.name.toLocaleLowerCase() ===
          location.trim().toLocaleLowerCase() && distanceKm(point, place) < 0.1,
    );
    return match?.name ?? '';
  } catch {
    return '';
  }
}

export async function updateListingStatus(
  id: string,
  sellerId: string,
  status: 'Available' | 'Inactive',
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE listings
     SET status = $3
     WHERE id = $1 AND seller_id = $2
       AND status IN ('Available', 'Inactive')
     RETURNING id`,
    [id, sellerId, status],
  );
  return Boolean(result.rowCount);
}

export async function deleteListing(
  id: string,
  sellerId: string,
): Promise<boolean> {
  const result = await pool.query(
    'DELETE FROM listings WHERE id = $1 AND seller_id = $2 RETURNING id',
    [id, sellerId],
  );

  return Boolean(result.rowCount);
}

export async function getMessages(userId: string): Promise<MessageThread[]> {
  const { rows } = await pool.query(
    `
      SELECT
        c.id,
        c.updated_at,
        other_user.id AS user_id,
        other_user.name AS user_name,
        other_user.avatar AS user_avatar,
        (SELECT COUNT(*)::int FROM messages unread
         WHERE unread.conversation_id = c.id
           AND unread.receiver_id = $1
           AND unread.read_at IS NULL) AS unread_count,
        COALESCE((
          SELECT m.text
          FROM messages m
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC
          LIMIT 1
        ), '') AS last_message
      FROM conversations c
      JOIN users other_user ON other_user.id = CASE
        WHEN c.participant_one_id = $1 THEN c.participant_two_id
        ELSE c.participant_one_id
      END
      WHERE c.participant_one_id = $1 OR c.participant_two_id = $1
      ORDER BY c.updated_at DESC
    `,
    [userId],
  );

  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    userName: String(row.user_name),
    userAvatar: String(row.user_avatar ?? ''),
    lastMessage: String(row.last_message ?? ''),
    updatedAt: row.updated_at
      ? new Date(row.updated_at).toISOString()
      : new Date().toISOString(),
    status: 'Active',
    unread: toNumber(row.unread_count),
  }));
}

export async function createMessage(payload: {
  senderId: string;
  receiverId: string;
  text: string;
  listingId?: string;
}): Promise<{ conversationId: string; message: string } | null> {
  if (payload.senderId === payload.receiverId) {
    return null;
  }

  const participantOne = [payload.senderId, payload.receiverId].sort()[0];
  const participantTwo = [payload.senderId, payload.receiverId].sort()[1];
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const existingUsers = await client.query(
      'SELECT COUNT(*)::int AS count FROM users WHERE id IN ($1, $2)',
      [payload.senderId, payload.receiverId],
    );

    if ((existingUsers.rows[0]?.count ?? 0) < 2) {
      await client.query('ROLLBACK');
      return null;
    }

    if (payload.listingId) {
      const listing = await client.query(
        `SELECT id FROM listings WHERE id = $1 AND seller_id = $2 AND status = 'Available' AND removed_at IS NULL`,
        [payload.listingId, payload.receiverId],
      );
      if (!listing.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
    }
    const contextColumn = payload.listingId
      ? await client.query(
          `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'messages' AND column_name = 'listing_id') AS available`,
        )
      : null;
    const hasContext = Boolean(
      payload.listingId && contextColumn?.rows[0]?.available,
    );

    const conversation = await client.query(
      `INSERT INTO conversations (id, participant_one_id, participant_two_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (participant_one_id, participant_two_id)
       DO UPDATE SET updated_at = now()
       RETURNING id`,
      [randomUUID(), participantOne, participantTwo],
    );
    const conversationId = String(conversation.rows[0].id);

    await client.query(
      `INSERT INTO messages (id, conversation_id, sender_id, receiver_id, text${hasContext ? ', listing_id' : ''}) VALUES ($1, $2, $3, $4, $5${hasContext ? ', $6' : ''})`,
      [
        randomUUID(),
        conversationId,
        payload.senderId,
        payload.receiverId,
        payload.text,
        ...(hasContext ? [payload.listingId] : []),
      ],
    );
    await client.query('COMMIT');

    await createNotification({
      userId: payload.receiverId,
      type: 'Message',
      title: 'New message',
      body: payload.text.slice(0, 160),
      href: `/messages/${conversationId}`,
    }).catch(() => undefined);

    return { conversationId, message: payload.text };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getConversation(
  conversationId: string,
  userId: string,
): Promise<MessageConversation | null> {
  const { rows } = await pool.query(
    `SELECT
       c.id AS conversation_id,
       other_user.id AS other_user_id,
       other_user.name AS other_user_name,
       other_user.avatar AS other_user_avatar,
       m.id AS message_id,
       m.sender_id,
       m.text,
      to_jsonb(m)->>'listing_id' AS listing_id,
      listing.title AS listing_title,
       m.created_at
     FROM conversations c
     JOIN users other_user ON other_user.id = CASE
       WHEN c.participant_one_id = $2 THEN c.participant_two_id
       ELSE c.participant_one_id
     END
     LEFT JOIN messages m ON m.conversation_id = c.id
    LEFT JOIN listings listing ON listing.id = to_jsonb(m)->>'listing_id' AND listing.removed_at IS NULL
     WHERE c.id = $1 AND ($2 = c.participant_one_id OR $2 = c.participant_two_id)
     ORDER BY m.created_at ASC`,
    [conversationId, userId],
  );

  if (!rows.length) {
    return null;
  }

  const messages: ConversationMessage[] = rows
    .filter((row) => row.message_id)
    .map((row) => ({
      id: String(row.message_id),
      senderId: String(row.sender_id),
      text: String(row.text),
      listingId: row.listing_title ? String(row.listing_id) : null,
      listingTitle: row.listing_title ? String(row.listing_title) : null,
      createdAt: new Date(row.created_at).toISOString(),
    }));

  return {
    id: String(rows[0].conversation_id),
    otherUser: {
      id: String(rows[0].other_user_id),
      name: String(rows[0].other_user_name),
      avatar: String(rows[0].other_user_avatar ?? ''),
    },
    messages,
  };
}

export async function markConversationRead(
  conversationId: string,
  userId: string,
): Promise<void> {
  await pool.query(
    `UPDATE messages SET read_at = now()
     WHERE conversation_id = $1 AND receiver_id = $2 AND read_at IS NULL`,
    [conversationId, userId],
  );
}

export async function replyToConversation(input: {
  conversationId: string;
  senderId: string;
  text: string;
}): Promise<ConversationMessage | null> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const conversation = await client.query(
      `SELECT CASE
         WHEN participant_one_id = $2 THEN participant_two_id
         WHEN participant_two_id = $2 THEN participant_one_id
         ELSE NULL
       END AS receiver_id
       FROM conversations
       WHERE id = $1
       FOR UPDATE`,
      [input.conversationId, input.senderId],
    );
    const receiverId = conversation.rows[0]?.receiver_id;

    if (!receiverId) {
      await client.query('ROLLBACK');
      return null;
    }

    const blocked = await client.query(
      `SELECT 1 FROM user_blocks
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)
       LIMIT 1`,
      [input.senderId, receiverId],
    );
    if (blocked.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }

    const inserted = await client.query(
      `INSERT INTO messages (id, conversation_id, sender_id, receiver_id, text)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, sender_id, text, created_at`,
      [
        randomUUID(),
        input.conversationId,
        input.senderId,
        receiverId,
        input.text,
      ],
    );
    await client.query(
      'UPDATE conversations SET updated_at = now() WHERE id = $1',
      [input.conversationId],
    );
    await client.query('COMMIT');

    await createNotification({
      userId: receiverId,
      type: 'Message',
      title: 'New message',
      body: input.text.slice(0, 160),
      href: `/messages/${input.conversationId}`,
    }).catch(() => undefined);

    const message = inserted.rows[0];
    return {
      id: String(message.id),
      senderId: String(message.sender_id),
      text: String(message.text),
      createdAt: new Date(message.created_at).toISOString(),
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getMarketplaceOffers(
  userId: string,
): Promise<MarketplaceOffer[]> {
  await pool.query('SELECT expire_zhelf_offers()').catch(() => undefined);
  const { rows } = await pool.query(
    `SELECT
       o.id,
       o.listing_id,
       requested.title AS listing_title,
       requested.seller_id,
       seller.name AS seller_name,
       o.buyer_id,
       buyer.name AS buyer_name,
       o.offer_type,
       o.amount,
       o.swap_listing_id,
       offered.title AS swap_listing_title,
       o.message,
       o.status,
      o.counter_of,
       t.id AS transaction_id,
       o.created_at
     FROM offers o
     JOIN listings requested ON requested.id = o.listing_id
     JOIN users seller ON seller.id = requested.seller_id
     JOIN users buyer ON buyer.id = o.buyer_id
     LEFT JOIN listings offered ON offered.id = o.swap_listing_id
     LEFT JOIN transactions t ON t.offer_id = o.id
     WHERE requested.seller_id = $1 OR o.buyer_id = $1
     ORDER BY o.created_at DESC`,
    [userId],
  );

  return rows.map((row) => ({
    id: String(row.id),
    listingId: String(row.listing_id),
    listingTitle: String(row.listing_title),
    sellerId: String(row.seller_id),
    sellerName: String(row.seller_name),
    buyerId: String(row.buyer_id),
    buyerName: String(row.buyer_name),
    offerType: row.offer_type as OfferType,
    amount: row.amount == null ? null : toNumber(row.amount),
    swapListingId:
      row.swap_listing_id == null ? null : String(row.swap_listing_id),
    swapListingTitle:
      row.swap_listing_title == null ? null : String(row.swap_listing_title),
    message: String(row.message ?? ''),
    status: row.status as OfferStatus,
    counteredBySeller: row.counter_of != null,
    transactionId:
      row.transaction_id == null ? null : String(row.transaction_id),
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function createMarketplaceOffer(input: {
  listingId: string;
  buyerId: string;
  offerType: OfferType;
  amount: number | null;
  swapListingId: string | null;
  message: string;
}): Promise<string | null> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const requestedResult = await client.query(
      `SELECT l.seller_id, l.trade_mode, l.status
       FROM listings l
       JOIN users seller ON seller.id = l.seller_id
       JOIN users buyer ON buyer.id = $2
       WHERE l.id = $1 AND l.removed_at IS NULL
         AND seller.deleted_at IS NULL AND seller.suspended_at IS NULL
         AND buyer.deleted_at IS NULL AND buyer.suspended_at IS NULL
       FOR UPDATE OF l`,
      [input.listingId, input.buyerId],
    );
    const requested = requestedResult.rows[0];

    if (
      !requested ||
      requested.seller_id === input.buyerId ||
      requested.status !== 'Available' ||
      (input.offerType === 'Purchase' &&
        !['Sell', 'Sell or swap'].includes(requested.trade_mode)) ||
      (input.offerType === 'Give' && requested.trade_mode !== 'Give') ||
      (input.offerType === 'Swap' &&
        !['Swap', 'Sell or swap'].includes(requested.trade_mode))
    ) {
      await client.query('ROLLBACK');
      return null;
    }

    if (
      input.offerType === 'Purchase' &&
      (!input.amount || input.amount <= 0)
    ) {
      await client.query('ROLLBACK');
      return null;
    }

    if (input.offerType === 'Swap') {
      if (!input.swapListingId || input.swapListingId === input.listingId) {
        await client.query('ROLLBACK');
        return null;
      }

      const offered = await client.query(
        `SELECT id
         FROM listings
         WHERE id = $1 AND seller_id = $2 AND status = 'Available' AND removed_at IS NULL
         FOR UPDATE`,
        [input.swapListingId, input.buyerId],
      );

      if (!offered.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
    }

    const offerId = randomUUID();
    await client.query(
      `INSERT INTO offers (id, listing_id, buyer_id, offer_type, amount, swap_listing_id, message, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now() + interval '7 days')`,
      [
        offerId,
        input.listingId,
        input.buyerId,
        input.offerType,
        input.offerType === 'Purchase' ? input.amount : null,
        input.offerType === 'Swap' ? input.swapListingId : null,
        input.message.trim(),
      ],
    );
    await client.query('COMMIT');
    await createNotification({
      userId: requested.seller_id,
      type: input.offerType === 'Swap' ? 'Swap' : 'Offer',
      title: input.offerType === 'Swap' ? 'New swap proposal' : 'New offer',
      body:
        input.offerType === 'Purchase' && input.amount
          ? `An offer of ${input.amount.toFixed(2)} was received.`
          : input.offerType === 'Give'
            ? 'Someone requested this free item.'
            : 'A swap proposal was received.',
      href: '/offers',
    }).catch(() => undefined);
    return offerId;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function respondToMarketplaceOffer(input: {
  offerId: string;
  actorId: string;
  action: 'Accept' | 'Decline';
}): Promise<string | null | false> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT o.*, l.seller_id, l.status AS listing_status
       FROM offers o
       JOIN listings l ON l.id = o.listing_id
      WHERE o.id = $1 AND (o.expires_at IS NULL OR o.expires_at > now()) AND l.removed_at IS NULL
       FOR UPDATE OF o, l`,
      [input.offerId],
    );
    const offer = result.rows[0];

    if (
      !offer ||
      (offer.counter_of ? offer.buyer_id : offer.seller_id) !== input.actorId ||
      offer.status !== 'Pending'
    ) {
      await client.query('ROLLBACK');
      return false;
    }

    if (input.action === 'Decline') {
      await client.query(
        `UPDATE offers SET status = 'Declined', updated_at = now() WHERE id = $1`,
        [input.offerId],
      );
      await client.query('COMMIT');
      await createNotification({
        userId: offer.counter_of ? offer.seller_id : offer.buyer_id,
        type: 'Offer',
        title: 'Offer declined',
        href: '/offers',
      }).catch(() => undefined);
      return null;
    }

    if (offer.listing_status !== 'Available') {
      await client.query('ROLLBACK');
      return false;
    }

    if (offer.offer_type === 'Swap') {
      const offered = await client.query(
        `SELECT id
         FROM listings
         WHERE id = $1 AND seller_id = $2 AND status = 'Available' AND removed_at IS NULL
         FOR UPDATE`,
        [offer.swap_listing_id, offer.buyer_id],
      );
      if (!offered.rowCount) {
        await client.query('ROLLBACK');
        return false;
      }
    }

    const transactionId = randomUUID();
    await client.query(
      `INSERT INTO transactions
        (id, offer_id, listing_id, buyer_id, seller_id, transaction_type, amount)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        transactionId,
        input.offerId,
        offer.listing_id,
        offer.buyer_id,
        offer.seller_id,
        offer.offer_type,
        offer.amount,
      ],
    );

    if (offer.offer_type === 'Swap') {
      await client.query(
        `INSERT INTO swaps (id, transaction_id, offer_id, requested_listing_id, offered_listing_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          randomUUID(),
          transactionId,
          input.offerId,
          offer.listing_id,
          offer.swap_listing_id,
        ],
      );
      await client.query(
        `UPDATE listings SET status = 'Reserved' WHERE id = $1 AND status = 'Available'`,
        [offer.swap_listing_id],
      );
    }

    await client.query(
      `UPDATE listings SET status = 'Reserved' WHERE id = $1 AND status = 'Available'`,
      [offer.listing_id],
    );
    await client.query(
      `UPDATE offers SET status = 'Accepted', updated_at = now() WHERE id = $1`,
      [input.offerId],
    );
    await client.query(
      `UPDATE offers SET status = 'Declined', updated_at = now()
       WHERE listing_id = $1 AND id <> $2 AND status = 'Pending'`,
      [offer.listing_id, input.offerId],
    );
    await client.query('COMMIT');
    await createNotification({
      userId: offer.counter_of ? offer.seller_id : offer.buyer_id,
      type: offer.offer_type === 'Swap' ? 'Swap' : 'Transaction',
      title: offer.offer_type === 'Swap' ? 'Swap accepted' : 'Offer accepted',
      body: 'The marketplace transaction is now pending completion.',
      href: '/transactions',
    }).catch(() => undefined);
    return transactionId;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function counterMarketplaceOffer(input: {
  offerId: string;
  sellerId: string;
  amount: number | null;
  swapListingId: string | null;
  message: string;
}): Promise<boolean> {
  const result = await pool.query(
    `UPDATE offers o
     SET amount = $3,
         swap_listing_id = $4,
         message = $5,
         counter_of = COALESCE(o.counter_of, o.id),
         expires_at = now() + interval '7 days',
         updated_at = now()
     WHERE o.id = $1
       AND o.status = 'Pending'
      AND o.counter_of IS NULL
      AND (o.expires_at IS NULL OR o.expires_at > now())
       AND EXISTS (
         SELECT 1 FROM listings l
         WHERE l.id = o.listing_id AND l.seller_id = $2 AND l.status = 'Available' AND l.removed_at IS NULL
       )
       AND (
         (o.offer_type = 'Purchase' AND $3 > 0)
         OR
         (o.offer_type = 'Swap' AND EXISTS (
           SELECT 1 FROM listings offered WHERE offered.id = $4 AND offered.seller_id = o.buyer_id
             AND offered.status = 'Available' AND offered.removed_at IS NULL
         ))
       )
    RETURNING o.id, o.buyer_id, o.offer_type`,
    [
      input.offerId,
      input.sellerId,
      input.amount,
      input.swapListingId,
      input.message.trim(),
    ],
  );
  if (!result.rowCount) return false;
  await createNotification({
    userId: result.rows[0].buyer_id,
    type: result.rows[0].offer_type === 'Swap' ? 'Swap' : 'Offer',
    title: 'Counterproposal received',
    href: '/offers',
  }).catch(() => undefined);
  return true;
}

export async function withdrawMarketplaceOffer(
  offerId: string,
  buyerId: string,
): Promise<boolean> {
  const result = await pool.query(
    `UPDATE offers SET status = 'Withdrawn', updated_at = now()
     WHERE id = $1 AND buyer_id = $2 AND status = 'Pending'
     RETURNING id`,
    [offerId, buyerId],
  );
  return Boolean(result.rowCount);
}

export async function getMarketplaceTransactions(
  userId: string,
): Promise<MarketplaceTransaction[]> {
  const { rows } = await pool.query(
    `SELECT
       t.id,
       t.offer_id,
       t.listing_id,
       requested.title AS listing_title,
       t.transaction_type,
       t.amount,
       swap.offered_listing_id AS swap_listing_id,
       offered.title AS swap_listing_title,
       t.buyer_id,
       buyer.name AS buyer_name,
       t.seller_id,
       seller.name AS seller_name,
       t.status,
       t.buyer_confirmed_at,
       t.seller_confirmed_at,
       t.completed_at,
       EXISTS (SELECT 1 FROM reviews r WHERE r.transaction_id = t.id AND r.reviewer_id = $1) AS reviewed_by_me
     FROM transactions t
     JOIN listings requested ON requested.id = t.listing_id
     JOIN users buyer ON buyer.id = t.buyer_id
     JOIN users seller ON seller.id = t.seller_id
     LEFT JOIN swaps swap ON swap.transaction_id = t.id
     LEFT JOIN listings offered ON offered.id = swap.offered_listing_id
     WHERE t.buyer_id = $1 OR t.seller_id = $1
     ORDER BY t.created_at DESC`,
    [userId],
  );

  return rows.map((row) => ({
    id: String(row.id),
    offerId: String(row.offer_id),
    listingId: String(row.listing_id),
    listingTitle: String(row.listing_title),
    transactionType: row.transaction_type as OfferType,
    amount: row.amount == null ? null : toNumber(row.amount),
    swapListingId:
      row.swap_listing_id == null ? null : String(row.swap_listing_id),
    swapListingTitle:
      row.swap_listing_title == null ? null : String(row.swap_listing_title),
    buyerId: String(row.buyer_id),
    buyerName: String(row.buyer_name),
    sellerId: String(row.seller_id),
    sellerName: String(row.seller_name),
    status: row.status as 'Pending' | 'Completed' | 'Cancelled',
    buyerConfirmedAt: row.buyer_confirmed_at
      ? new Date(row.buyer_confirmed_at).toISOString()
      : null,
    sellerConfirmedAt: row.seller_confirmed_at
      ? new Date(row.seller_confirmed_at).toISOString()
      : null,
    completedAt: row.completed_at
      ? new Date(row.completed_at).toISOString()
      : null,
    reviewedByMe: Boolean(row.reviewed_by_me),
  }));
}

export async function completeMarketplaceTransaction(
  transactionId: string,
  userId: string,
  action: 'Complete' | 'Cancel' = 'Complete',
): Promise<'Confirmed' | 'Completed' | 'Cancelled' | null> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT id, listing_id, buyer_id, seller_id, transaction_type, status,
              buyer_confirmed_at, seller_confirmed_at,
              EXISTS (SELECT 1 FROM payments WHERE transaction_id = $1 AND status = 'Paid') AS payment_confirmed
       FROM transactions
       WHERE id = $1 AND (buyer_id = $2 OR seller_id = $2)
       FOR UPDATE`,
      [transactionId, userId],
    );
    const transaction = result.rows[0];
    if (!transaction || transaction.status !== 'Pending') {
      await client.query('ROLLBACK');
      return null;
    }

    if (action === 'Cancel') {
      const payment = await client.query(
        `SELECT status FROM payments WHERE transaction_id = $1 AND status IN ('RequiresAction', 'Pending', 'Paid')`,
        [transactionId],
      );
      if (payment.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      await client.query(
        `UPDATE transactions SET status = 'Cancelled', cancelled_at = now() WHERE id = $1`,
        [transactionId],
      );
      await client.query(
        `UPDATE listings SET status = 'Available'
         WHERE id IN (
           SELECT listing_id FROM transactions WHERE id = $1
           UNION
           SELECT offered_listing_id FROM swaps WHERE transaction_id = $1
         )`,
        [transactionId],
      );
      await client.query(
        `UPDATE swaps SET status = 'Cancelled', completed_at = NULL WHERE transaction_id = $1`,
        [transactionId],
      );
      await client.query('COMMIT');
      return 'Cancelled';
    }

    if (
      transaction.transaction_type === 'Purchase' &&
      !transaction.payment_confirmed
    ) {
      await client.query('ROLLBACK');
      return null;
    }

    if (transaction.buyer_id === userId) {
      await client.query(
        `UPDATE transactions SET buyer_confirmed_at = COALESCE(buyer_confirmed_at, now()) WHERE id = $1`,
        [transactionId],
      );
    } else {
      await client.query(
        `UPDATE transactions SET seller_confirmed_at = COALESCE(seller_confirmed_at, now()) WHERE id = $1`,
        [transactionId],
      );
    }

    const confirmed = await client.query(
      `SELECT buyer_confirmed_at, seller_confirmed_at FROM transactions WHERE id = $1`,
      [transactionId],
    );
    const bothConfirmed =
      confirmed.rows[0]?.buyer_confirmed_at &&
      confirmed.rows[0]?.seller_confirmed_at;

    if (bothConfirmed) {
      await client.query(
        `UPDATE transactions SET status = 'Completed', completed_at = now() WHERE id = $1`,
        [transactionId],
      );
      await client.query(
        `UPDATE listings SET status = 'Sold'
         WHERE id IN (
           SELECT listing_id FROM transactions WHERE id = $1
           UNION
           SELECT offered_listing_id FROM swaps WHERE transaction_id = $1
         )`,
        [transactionId],
      );
      if (transaction.transaction_type === 'Swap') {
        await client.query(
          `UPDATE swaps SET status = 'Completed', completed_at = now() WHERE transaction_id = $1`,
          [transactionId],
        );
      }
    }

    await client.query('COMMIT');

    if (bothConfirmed) {
      await Promise.all([
        createNotification({
          userId: transaction.buyer_id,
          type: 'Transaction',
          title: 'Transaction completed',
          href: '/transactions',
        }).catch(() => undefined),
        createNotification({
          userId: transaction.seller_id,
          type: 'Transaction',
          title: 'Transaction completed',
          href: '/transactions',
        }).catch(() => undefined),
      ]);
      return 'Completed';
    }

    await createNotification({
      userId:
        transaction.buyer_id === userId
          ? transaction.seller_id
          : transaction.buyer_id,
      type: 'Transaction',
      title: 'Completion confirmation received',
      body: 'Confirm completion when the handoff is finished.',
      href: '/transactions',
    }).catch(() => undefined);
    return 'Confirmed';
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function createMarketplaceReview(input: {
  transactionId: string;
  reviewerId: string;
  rating: number;
  comment: string;
}): Promise<string | null> {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const transactionResult = await client.query(
      `SELECT buyer_id, seller_id, status
       FROM transactions
       WHERE id = $1 AND (buyer_id = $2 OR seller_id = $2)
       FOR UPDATE`,
      [input.transactionId, input.reviewerId],
    );
    const transaction = transactionResult.rows[0];
    if (!transaction || transaction.status !== 'Completed') {
      await client.query('ROLLBACK');
      return null;
    }

    const revieweeId =
      transaction.buyer_id === input.reviewerId
        ? transaction.seller_id
        : transaction.buyer_id;
    const reviewId = randomUUID();
    const inserted = await client.query(
      `INSERT INTO reviews (id, transaction_id, reviewer_id, reviewee_id, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (transaction_id, reviewer_id) DO NOTHING
       RETURNING id`,
      [
        reviewId,
        input.transactionId,
        input.reviewerId,
        revieweeId,
        input.rating,
        input.comment.trim(),
      ],
    );
    if (!inserted.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }

    await client.query(
      `UPDATE users SET rating = (
         SELECT ROUND(AVG(rating)::numeric, 1) FROM reviews WHERE reviewee_id = $1
       ) WHERE id = $1`,
      [revieweeId],
    );
    await client.query('COMMIT');
    return reviewId;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function createListingReport(input: {
  listingId: string;
  reporterId: string;
  reason: ListingReportReason;
  details: string;
}): Promise<string | null> {
  const result = await pool.query(
    `INSERT INTO listing_reports (id, listing_id, reporter_id, reason, details)
     SELECT $1, l.id, $2, $3, $4
     FROM listings l
     WHERE l.id = $5 AND l.seller_id <> $2
     ON CONFLICT (listing_id, reporter_id) WHERE status = 'Open' DO NOTHING
     RETURNING id`,
    [
      randomUUID(),
      input.reporterId,
      input.reason,
      input.details.trim(),
      input.listingId,
    ],
  );

  return result.rows[0] ? String(result.rows[0].id) : null;
}

export async function getListingReports(): Promise<ListingReport[]> {
  const { rows } = await pool.query(
    `SELECT
       r.id,
       r.listing_id,
       l.title AS listing_title,
       r.reporter_id,
       u.name AS reporter_name,
       r.reason,
       r.details,
       r.status,
       r.created_at
     FROM listing_reports r
     JOIN listings l ON l.id = r.listing_id
     JOIN users u ON u.id = r.reporter_id
     ORDER BY CASE WHEN r.status = 'Open' THEN 0 ELSE 1 END, r.created_at DESC`,
  );

  return rows.map((row) => ({
    id: String(row.id),
    listingId: String(row.listing_id),
    listingTitle: String(row.listing_title),
    reporterId: String(row.reporter_id),
    reporterName: String(row.reporter_name),
    reason: row.reason as ListingReportReason,
    details: String(row.details ?? ''),
    status: row.status as ListingReportStatus,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function updateListingReportStatus(input: {
  reportId: string;
  moderatorId: string;
  status: Exclude<ListingReportStatus, 'Open'>;
}): Promise<boolean> {
  if (!(await isDatabaseModerator(input.moderatorId))) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE listing_reports
     SET status = $3, reviewed_by = $2, reviewed_at = now()
     WHERE id = $1 AND status = 'Open'
     RETURNING id`,
      [input.reportId, input.moderatorId, input.status],
    );

    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id)
       VALUES ($1, $2, $3, 'listing_report', $4)`,
      [
        randomUUID(),
        input.moderatorId,
        `listing_report.${input.status.toLowerCase()}`,
        input.reportId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function isDatabaseModerator(userId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM user_roles r JOIN users u ON u.id = r.user_id
     WHERE r.user_id = $1 AND r.role IN ('moderator', 'admin')
       AND u.deleted_at IS NULL AND u.suspended_at IS NULL LIMIT 1`,
    [userId],
  );
  return Boolean(rows.length);
}

export async function isRestrictedUser(userId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM users WHERE id = $1 AND (deleted_at IS NOT NULL OR suspended_at IS NOT NULL) LIMIT 1`,
    [userId],
  );
  return Boolean(rows.length);
}

export async function isDatabaseAdmin(userId: string): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM user_roles r JOIN users u ON u.id = r.user_id
    WHERE r.user_id = $1 AND r.role = 'admin' AND u.deleted_at IS NULL AND u.suspended_at IS NULL`,
    [userId],
  );
  return Boolean(rows.length);
}

async function categoryCatalogAvailable(): Promise<boolean> {
  const { rows } =
    await pool.query(`SELECT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'categories' AND column_name = 'updated_at') AS available`);
  return Boolean(rows[0]?.available);
}

export async function getActiveCategories(): Promise<string[]> {
  if (!(await categoryCatalogAvailable())) return [...LISTING_CATEGORIES];
  const { rows } = await pool.query(
    `SELECT name FROM categories WHERE active AND parent_id IS NULL ORDER BY sort_order, name`,
  );
  return rows.map((row) => String(row.name));
}

export async function manageCategory(
  actorId: string,
  input: { id?: string; name?: string; active?: boolean },
): Promise<boolean> {
  if (!(await isDatabaseAdmin(actorId)) || !(await categoryCatalogAvailable()))
    return false;
  const name = input.name?.trim() ?? '';
  if (
    !input.id &&
    (!name ||
      name.length > 80 ||
      !/^[\p{L}\p{N} &.'-]+$/u.test(name) ||
      name.toLowerCase() === 'all categories')
  )
    return false;
  if (input.id && typeof input.active !== 'boolean') return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = input.id
      ? await client.query(
          `UPDATE categories SET active = $2, updated_at = now() WHERE id = $1 AND parent_id IS NULL RETURNING id`,
          [input.id, input.active],
        )
      : await client.query(
          `INSERT INTO categories (id, name, sort_order) VALUES ($1, $2, 1000) ON CONFLICT DO NOTHING RETURNING id`,
          [randomUUID(), name],
        );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id)
      VALUES ($1, $2, $3, 'category', $4)`,
      [
        randomUUID(),
        actorId,
        input.id
          ? input.active
            ? 'category.enabled'
            : 'category.disabled'
          : 'category.created',
        result.rows[0].id,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function updateUserProfile(input: {
  userId: string;
  name: string;
  avatar: string;
  location: string;
  bio: string;
  countryCode: string | null;
  preferredCurrency: string;
}): Promise<boolean> {
  const country = input.countryCode?.trim().toUpperCase() || null;
  const currency = input.preferredCurrency.trim().toUpperCase();
  if (
    input.name.trim().length < 2 ||
    input.name.trim().length > 80 ||
    input.bio.length > 500 ||
    input.location.length > 160 ||
    (country !== null && !/^[A-Z]{2}$/.test(country)) ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    return false;
  }

  const result = await pool.query(
    `UPDATE users
     SET name = $2, avatar = $3, location = $4, bio = $5,
         country_code = $6, preferred_currency = $7
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id`,
    [
      input.userId,
      input.name.trim(),
      input.avatar.trim(),
      input.location.trim(),
      input.bio.trim(),
      country,
      currency,
    ],
  );
  return Boolean(result.rowCount);
}

export async function getUserAccountSettings(userId: string): Promise<{
  avatar: string;
  countryCode: string;
  preferredCurrency: string;
} | null> {
  const { rows } = await pool.query(
    `SELECT avatar, country_code, preferred_currency FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [userId],
  );
  return rows[0]
    ? {
        avatar: String(rows[0].avatar ?? ''),
        countryCode: String(rows[0].country_code ?? '').trim(),
        preferredCurrency: String(rows[0].preferred_currency ?? 'USD').trim(),
      }
    : null;
}

export async function deleteUserAccount(userId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE users SET deleted_at = now(), name = 'Deleted member', avatar = '', bio = '', location = '', email = NULL, country_code = NULL
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING id`,
      [userId],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `UPDATE listings SET status = 'Inactive' WHERE seller_id = $1 AND status = 'Available'`,
      [userId],
    );
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id)
       VALUES ($1, $2, 'account.deleted', 'user', $2)`,
      [randomUUID(), userId],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface MarketplaceNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  inApp: boolean;
  email: boolean;
  push: boolean;
  offers: boolean;
  messages: boolean;
  swaps: boolean;
  transactions: boolean;
  expoPushToken?: string | null;
}

export async function createNotification(input: {
  userId: string;
  type: string;
  title: string;
  body?: string;
  href?: string;
}): Promise<void> {
  const { rows } = await pool.query(
    `SELECT u.email, p.in_app, p.email AS email_enabled, p.push,
            p.expo_push_token,
            p.offers, p.messages, p.swaps, p.transactions
     FROM users u
     LEFT JOIN notification_preferences p ON p.user_id = u.id
     WHERE u.id = $1`,
    [input.userId],
  );
  const recipient = rows[0];
  if (!recipient) return;

  const categoryEnabled =
    input.type === 'Offer'
      ? recipient.offers !== false
      : input.type === 'Message'
        ? recipient.messages !== false
        : input.type === 'Swap'
          ? recipient.swaps !== false
          : input.type === 'Transaction'
            ? recipient.transactions !== false
            : true;
  if (!categoryEnabled) return;

  if (recipient.in_app !== false) {
    await pool.query(
      `INSERT INTO notifications (id, user_id, type, title, body, href)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        randomUUID(),
        input.userId,
        input.type,
        input.title,
        input.body ?? '',
        input.href ?? null,
      ],
    );
  }

  const deliveries: Promise<unknown>[] = [];
  if (recipient.email_enabled !== false && recipient.email) {
    deliveries.push(
      sendResendEmail({
        to: String(recipient.email),
        subject: input.title,
        text: input.body || input.title,
      }).catch((error) => console.error('Email notification failed.', error)),
    );
  }
  if (recipient.push !== false && recipient.expo_push_token) {
    deliveries.push(
      sendExpoPush({
        token: String(recipient.expo_push_token),
        title: input.title,
        body: input.body || input.title,
        data: input.href ? { href: input.href } : undefined,
      }).catch((error) => console.error('Push notification failed.', error)),
    );
  }
  await Promise.all(deliveries);
}

export async function getNotifications(
  userId: string,
): Promise<MarketplaceNotification[]> {
  const { rows } = await pool.query(
    `SELECT id, type, title, body, href, read_at, created_at
     FROM notifications WHERE user_id = $1
     ORDER BY created_at DESC LIMIT 100`,
    [userId],
  );
  return rows.map((row) => ({
    id: String(row.id),
    type: String(row.type),
    title: String(row.title),
    body: String(row.body),
    href: row.href == null ? null : String(row.href),
    readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function markNotificationsRead(
  userId: string,
  notificationId?: string,
): Promise<boolean> {
  const result = notificationId
    ? await pool.query(
        `UPDATE notifications SET read_at = now()
         WHERE id = $1 AND user_id = $2 AND read_at IS NULL
         RETURNING id`,
        [notificationId, userId],
      )
    : await pool.query(
        `UPDATE notifications SET read_at = now()
         WHERE user_id = $1 AND read_at IS NULL
         RETURNING id`,
        [userId],
      );
  return Boolean(result.rowCount);
}

export async function getNotificationPreferences(
  userId: string,
): Promise<NotificationPreferences> {
  await pool.query(
    `INSERT INTO notification_preferences (user_id)
     VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  );
  const { rows } = await pool.query(
    `SELECT in_app, email, push, offers, messages, swaps, transactions, expo_push_token
     FROM notification_preferences WHERE user_id = $1`,
    [userId],
  );
  const row = rows[0];
  return {
    inApp: row?.in_app ?? true,
    email: row?.email ?? true,
    push: row?.push ?? true,
    offers: row?.offers ?? true,
    messages: row?.messages ?? true,
    swaps: row?.swaps ?? true,
    transactions: row?.transactions ?? true,
    expoPushToken: row?.expo_push_token ?? null,
  };
}

export async function updateNotificationPreferences(
  userId: string,
  preferences: NotificationPreferences,
): Promise<boolean> {
  const result = await pool.query(
    `INSERT INTO notification_preferences
       (user_id, in_app, email, push, offers, messages, swaps, transactions, expo_push_token, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
     ON CONFLICT (user_id) DO UPDATE
     SET in_app = EXCLUDED.in_app, email = EXCLUDED.email, push = EXCLUDED.push,
         offers = EXCLUDED.offers, messages = EXCLUDED.messages,
         swaps = EXCLUDED.swaps, transactions = EXCLUDED.transactions,
         expo_push_token = EXCLUDED.expo_push_token, updated_at = now()
     RETURNING user_id`,
    [
      userId,
      preferences.inApp,
      preferences.email,
      preferences.push,
      preferences.offers,
      preferences.messages,
      preferences.swaps,
      preferences.transactions,
      preferences.expoPushToken ?? null,
    ],
  );
  return Boolean(result.rowCount);
}

export async function blockUser(
  blockerId: string,
  blockedId: string,
  reason: string,
): Promise<boolean> {
  if (blockerId === blockedId || reason.length > 500) return false;
  const result = await pool.query(
    `INSERT INTO user_blocks (blocker_id, blocked_id, reason)
     VALUES ($1, $2, $3)
     ON CONFLICT (blocker_id, blocked_id) DO UPDATE SET reason = EXCLUDED.reason
     RETURNING blocker_id`,
    [blockerId, blockedId, reason.trim()],
  );
  return Boolean(result.rowCount);
}

export async function unblockUser(
  blockerId: string,
  blockedId: string,
): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2 RETURNING blocker_id`,
    [blockerId, blockedId],
  );
  return Boolean(result.rowCount);
}

export async function isUserBlocked(
  actorId: string,
  otherUserId: string,
): Promise<boolean> {
  const { rows } = await pool.query(
    `SELECT 1 FROM user_blocks
     WHERE (blocker_id = $1 AND blocked_id = $2)
        OR (blocker_id = $2 AND blocked_id = $1)
     LIMIT 1`,
    [actorId, otherUserId],
  );
  return Boolean(rows.length);
}

export async function createDispute(input: {
  transactionId: string;
  reporterId: string;
  reason: string;
  details: string;
}): Promise<string | null> {
  if (!input.reason.trim() || input.details.length > 4000) return null;
  const result = await pool.query(
    `INSERT INTO disputes (id, transaction_id, reporter_id, reason, details)
     SELECT $1, t.id, $2, $3, $4
     FROM transactions t
     WHERE t.id = $5 AND (t.buyer_id = $2 OR t.seller_id = $2)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [
      randomUUID(),
      input.reporterId,
      input.reason.trim(),
      input.details.trim(),
      input.transactionId,
    ],
  );
  return result.rows[0] ? String(result.rows[0].id) : null;
}

export async function createUserReport(input: {
  reporterId: string;
  reportedUserId: string;
  reason: string;
  details: string;
}): Promise<boolean> {
  if (
    !input.reason.trim() ||
    input.reason.length > 100 ||
    input.details.length > 4000 ||
    input.reporterId === input.reportedUserId
  )
    return false;
  const result = await pool.query(
    `INSERT INTO user_reports (id, reporter_id, reported_user_id, reason, details)
     SELECT $1, $2, u.id, $4, $5 FROM users u
     WHERE u.id = $3 AND u.deleted_at IS NULL
     ON CONFLICT DO NOTHING RETURNING id`,
    [
      randomUUID(),
      input.reporterId,
      input.reportedUserId,
      input.reason.trim(),
      input.details.trim(),
    ],
  );
  return Boolean(result.rowCount);
}

export async function reviewUserReport(
  actorId: string,
  reportId: string,
  status: 'Resolved' | 'Dismissed',
): Promise<boolean> {
  if (!(await isDatabaseModerator(actorId))) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE user_reports SET status = $3, reviewed_by = $2, reviewed_at = now()
       WHERE id = $1 AND status = 'Open' RETURNING id`,
      [reportId, actorId, status],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id)
      VALUES ($1, $2, $3, 'user_report', $4)`,
      [randomUUID(), actorId, `user_report.${status.toLowerCase()}`, reportId],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function suspendUser(
  actorId: string,
  userId: string,
  suspended: boolean,
): Promise<boolean> {
  if (!(await isDatabaseModerator(actorId))) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE users SET suspended_at = CASE WHEN $2 THEN now() ELSE NULL END
     WHERE id = $1 AND id <> $3 AND deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = $1 AND role IN ('admin', 'moderator'))
     RETURNING id`,
      [userId, suspended, actorId],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id)
       VALUES ($1, $2, $3, 'user', $4)`,
      [
        randomUUID(),
        actorId,
        suspended ? 'user.suspended' : 'user.unsuspended',
        userId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function removeListingByModerator(
  actorId: string,
  listingId: string,
  remove: boolean,
): Promise<boolean> {
  if (!(await isDatabaseModerator(actorId))) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE listings SET removed_at = CASE WHEN $2 THEN now() ELSE NULL END
     WHERE id = $1
     RETURNING id`,
      [listingId, remove],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id)
       VALUES ($1, $2, $3, 'listing', $4)`,
      [
        randomUUID(),
        actorId,
        remove ? 'listing.removed' : 'listing.restored',
        listingId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function setListingFeatured(
  actorId: string,
  listingId: string,
  featured: boolean,
): Promise<boolean> {
  if (!(await isDatabaseAdmin(actorId))) return false;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const available = await client.query(
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'listings' AND column_name = 'featured') AS available`,
    );
    if (!available.rows[0]?.available) {
      await client.query('ROLLBACK');
      return false;
    }
    const listing = await client.query(
      `UPDATE listings SET featured = $2 WHERE id = $1 AND removed_at IS NULL RETURNING id`,
      [listingId, featured],
    );
    if (!listing.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id) VALUES ($1, $2, $3, 'listing', $4)`,
      [
        randomUUID(),
        actorId,
        featured ? 'listing.featured' : 'listing.unfeatured',
        listingId,
      ],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getAdministrationOverview(userId: string) {
  if (!(await isDatabaseModerator(userId))) return null;
  const reportsTable = await pool.query(
    `SELECT to_regclass('public.user_reports') AS name`,
  );
  const canManageCategories = await isDatabaseAdmin(userId);
  const featuredColumn = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'listings' AND column_name = 'featured') AS available`,
  );
  const categories = (await categoryCatalogAvailable())
    ? await pool.query(
        `SELECT id, name, active FROM categories WHERE parent_id IS NULL ORDER BY sort_order, name`,
      )
    : null;
  const [totals, users, listings, transactions, audit] = await Promise.all([
    pool.query(`SELECT
      (SELECT COUNT(*)::int FROM users WHERE deleted_at IS NULL) AS users,
      (SELECT COUNT(*)::int FROM listings WHERE status = 'Available' AND removed_at IS NULL) AS listings,
      (SELECT COUNT(*)::int FROM transactions WHERE status = 'Completed') AS completed,
      (SELECT COUNT(*)::int FROM listing_reports WHERE status = 'Open') AS reports`),
    pool.query(`SELECT u.id, u.name, u.suspended_at, COALESCE(r.role, 'user') AS role
      FROM users u LEFT JOIN user_roles r ON r.user_id = u.id
      WHERE u.deleted_at IS NULL ORDER BY u.created_at DESC LIMIT 100`),
    pool.query(`SELECT l.id, l.title, l.status, l.removed_at, COALESCE((to_jsonb(l)->>'featured')::boolean, false) AS featured, u.name AS seller
      FROM listings l JOIN users u ON u.id = l.seller_id ORDER BY l.created_at DESC LIMIT 100`),
    pool.query(`SELECT t.id, t.transaction_type, t.status, t.amount, l.title
      FROM transactions t JOIN listings l ON l.id = t.listing_id ORDER BY t.created_at DESC LIMIT 100`),
    pool.query(`SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, COALESCE(u.name, 'Deleted member') AS actor
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 100`),
  ]);
  const userReports = reportsTable.rows[0]?.name
    ? await pool.query(`SELECT r.id, r.reason, r.details, r.status, r.created_at,
      reporter.name AS reporter, reported.name AS reported
    FROM user_reports r JOIN users reporter ON reporter.id = r.reporter_id
    JOIN users reported ON reported.id = r.reported_user_id
    ORDER BY CASE WHEN r.status = 'Open' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 100`)
    : null;
  return {
    totals: totals.rows[0],
    users: users.rows,
    listings: listings.rows,
    transactions: transactions.rows,
    audit: audit.rows,
    userReports: userReports?.rows ?? null,
    categories: categories?.rows ?? null,
    canManageCategories,
    featuredAvailable: Boolean(featuredColumn.rows[0]?.available),
  };
}

export interface PaymentCheckoutTransaction {
  id: string;
  buyerId: string;
  sellerId: string;
  listingTitle: string;
  amountMinor: number;
  currency: string;
  status: 'Pending' | 'Completed' | 'Cancelled';
}

export async function getPaymentCheckoutTransaction(
  transactionId: string,
  userId: string,
): Promise<PaymentCheckoutTransaction | null> {
  const { rows } = await pool.query(
    `SELECT t.id, t.buyer_id, t.seller_id, t.status,
          l.title AS listing_title, ROUND(t.amount * 100)::bigint AS amount_minor, l.currency
     FROM transactions t
     JOIN listings l ON l.id = t.listing_id
     WHERE t.id = $1 AND t.buyer_id = $2
       AND t.transaction_type = 'Purchase'`,
    [transactionId, userId],
  );
  if (!rows[0]) return null;
  return {
    id: String(rows[0].id),
    buyerId: String(rows[0].buyer_id),
    sellerId: String(rows[0].seller_id),
    listingTitle: String(rows[0].listing_title),
    amountMinor: toNumber(rows[0].amount_minor),
    currency: String(rows[0].currency || 'USD').toUpperCase(),
    status: rows[0].status,
  };
}

export async function reservePaymentCheckout(
  transactionId: string,
  userId: string,
): Promise<PaymentCheckoutTransaction | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT t.id, t.buyer_id, t.seller_id, t.status,
              l.title AS listing_title, ROUND(t.amount * 100)::bigint AS amount_minor, l.currency
       FROM transactions t JOIN listings l ON l.id = t.listing_id
       WHERE t.id = $1 AND t.buyer_id = $2 AND t.transaction_type = 'Purchase'
       FOR UPDATE OF t`,
      [transactionId, userId],
    );
    const row = result.rows[0];
    if (!row || row.status !== 'Pending' || toNumber(row.amount_minor) <= 0) {
      await client.query('ROLLBACK');
      return null;
    }
    const existing = await client.query(
      'SELECT status FROM payments WHERE transaction_id = $1 FOR UPDATE',
      [transactionId],
    );
    if (
      existing.rowCount &&
      !['Pending', 'RequiresAction'].includes(existing.rows[0].status)
    ) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query(
      `INSERT INTO payments (id, transaction_id, provider, status, amount_minor, currency, idempotency_key)
       VALUES ($1, $2, 'stripe', 'Pending', $3, $4, $5) ON CONFLICT (transaction_id) DO NOTHING`,
      [
        randomUUID(),
        transactionId,
        row.amount_minor,
        row.currency || 'USD',
        `stripe-checkout-${transactionId}`,
      ],
    );
    await client.query('COMMIT');
    return {
      id: String(row.id),
      buyerId: String(row.buyer_id),
      sellerId: String(row.seller_id),
      listingTitle: String(row.listing_title),
      amountMinor: toNumber(row.amount_minor),
      currency: String(row.currency || 'USD').toUpperCase(),
      status: row.status,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function upsertPaymentRecord(input: {
  transactionId: string;
  providerPaymentId: string | null;
  status:
    | 'RequiresAction'
    | 'Pending'
    | 'Paid'
    | 'Failed'
    | 'Refunded'
    | 'Cancelled';
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
}): Promise<string> {
  const paymentId = randomUUID();
  const { rows } = await pool.query(
    `INSERT INTO payments
       (id, transaction_id, provider, provider_payment_id, status,
        amount_minor, currency, idempotency_key)
     VALUES ($1, $2, 'stripe', $3, $4, $5, $6, $7)
     ON CONFLICT (transaction_id) DO UPDATE
     SET provider_payment_id = COALESCE(EXCLUDED.provider_payment_id, payments.provider_payment_id),
         status = CASE WHEN payments.status = 'Paid' THEN payments.status ELSE EXCLUDED.status END,
         amount_minor = EXCLUDED.amount_minor,
         currency = EXCLUDED.currency,
         updated_at = now()
     RETURNING id`,
    [
      paymentId,
      input.transactionId,
      input.providerPaymentId,
      input.status,
      input.amountMinor,
      input.currency,
      input.idempotencyKey,
    ],
  );
  return String(rows[0].id);
}

export async function processPaymentEvent(input: {
  providerEventId: string;
  eventType: string;
  transactionId: string;
  providerSessionId: string;
  amountMinor: number;
  currency: string;
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const event = await client.query(
      `INSERT INTO payment_events
         (id, provider, provider_event_id, event_type, payload)
       VALUES ($1, 'stripe', $2, $3, $4)
       ON CONFLICT (provider, provider_event_id) DO NOTHING
       RETURNING id`,
      [
        randomUUID(),
        input.providerEventId,
        input.eventType,
        JSON.stringify(input.payload),
      ],
    );
    if (!event.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }

    const paid =
      input.eventType === 'checkout.session.completed' ||
      input.eventType === 'checkout.session.async_payment_succeeded';
    const status = paid
      ? 'Paid'
      : input.eventType === 'checkout.session.expired'
        ? 'Cancelled'
        : 'Failed';
    const payment = await client.query(
      `UPDATE payments
       SET status = CASE WHEN status = 'Paid' THEN status ELSE $5 END,
           paid_at = CASE WHEN $5 = 'Paid' THEN COALESCE(paid_at, now()) ELSE paid_at END,
           updated_at = now()
       WHERE transaction_id = $1 AND provider_payment_id = $2
         AND amount_minor = $3 AND UPPER(currency) = UPPER($4)
       RETURNING id`,
      [
        input.transactionId,
        input.providerSessionId,
        input.amountMinor,
        input.currency,
        status,
      ],
    );
    if (!payment.rowCount) {
      throw new Error('Stripe checkout does not match a recorded payment.');
    }

    await client.query(
      `UPDATE payment_events SET processed_at = now()
       WHERE provider = 'stripe' AND provider_event_id = $1`,
      [input.providerEventId],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
