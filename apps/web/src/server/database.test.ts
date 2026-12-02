import { afterAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { createListing, getListings, getUser } from './database';
import { randomUUID } from 'node:crypto';

const testConnectionString = process.env.TEST_DATABASE_URL;
const pool = testConnectionString
  ? new Pool({ connectionString: testConnectionString })
  : null;

describe.skipIf(!testConnectionString)('database listing flow', () => {
  const demoUserId = `test-${randomUUID()}`;
  let createdListingId: string | null = null;

  afterAll(async () => {
    if (pool) {
      if (createdListingId) {
        await pool.query('DELETE FROM listings WHERE id = $1', [createdListingId]);
      }
      await pool.query('DELETE FROM users WHERE id = $1', [demoUserId]);
      await pool.end();
    }
  });

  it('creates a listing and exposes it in the marketplace feed', async () => {

    await pool?.query(
      `INSERT INTO users (id, name, avatar, rating, location, bio)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        demoUserId,
        'Ava Stone',
        '',
        4.8,
        'Manchester',
        'Local vintage collector',
      ],
    );

    const result = await createListing({
      title: 'Desk lamp',
      price: 79.99,
      category: 'Books',
      condition: 'Good',
      description: 'A compact desk lamp with warm light.',
      images: ['https://example.com/lamp.jpg'],
      location: 'Manchester',
      sellerId: demoUserId,
    });

    createdListingId = result.id;
    expect(result.status).toBe('Available');
    expect(result.id).toBeTruthy();

    const listings = await getListings();
    expect(listings.some((listing) => listing.id === result.id)).toBe(true);

    const user = await getUser(demoUserId);
    expect(user?.name).toBe('Ava Stone');
  });
});
