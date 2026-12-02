import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import {
  completeMarketplaceTransaction,
  counterMarketplaceOffer,
  createListing,
  createListingReport,
  createMessage,
  createMarketplaceOffer,
  createMarketplaceReview,
  createUserReport,
  getAdministrationOverview,
  getActiveCategories,
  getDiscoverySignals,
  getConversation,
  getListing,
  getPaymentCheckoutTransaction,
  getUser,
  isRestrictedUser,
  manageCategory,
  processPaymentEvent,
  removeListingByModerator,
  recordListingView,
  reservePaymentCheckout,
  respondToMarketplaceOffer,
  reviewUserReport,
  setListingFeatured,
  suspendUser,
  updateListingReportStatus,
  upsertPaymentRecord,
} from './database';

const databaseUrl = process.env.TEST_DATABASE_URL;
const enabled = Boolean(
  databaseUrl &&
  databaseUrl === process.env.DATABASE_URL &&
  process.env.ZHELF_DISPOSABLE_DATABASE === '1',
);
const pool = enabled ? new Pool({ connectionString: databaseUrl }) : null;
const sellerId = `seller-${randomUUID()}`;
const buyerId = `buyer-${randomUUID()}`;

describe.skipIf(!enabled)(
  'marketplace integration on a disposable database',
  () => {
    beforeAll(async () => {
      await pool!.query(
        `INSERT INTO users (id, name) VALUES ($1, 'Seller'), ($2, 'Buyer')`,
        [sellerId, buyerId],
      );
    });
    afterAll(async () => {
      await pool?.end();
    });

    it('requires verified payment and both confirmations after an accepted counteroffer', async () => {
      const listing = await createListing({
        sellerId,
        title: 'Book',
        price: 20,
        category: 'Books',
        subcategory: 'Fiction',
        condition: 'Good',
        tradeMode: 'Sell',
        deliveryMethods: ['Collection', 'Shipping'],
        description: '',
        location: 'Manchester',
        images: [],
      });
      expect((await getListing(listing.id))?.deliveryMethods).toEqual([
        'Collection',
        'Shipping',
      ]);
      expect((await getListing(listing.id))?.subcategory).toBe('Fiction');
      const offerId = await createMarketplaceOffer({
        listingId: listing.id,
        buyerId,
        offerType: 'Purchase',
        amount: 12.5,
        swapListingId: null,
        message: '',
      });
      expect(offerId).toBeTruthy();
      expect(
        await counterMarketplaceOffer({
          offerId: offerId!,
          sellerId,
          amount: 15,
          swapListingId: null,
          message: '',
        }),
      ).toBe(true);
      expect(
        await respondToMarketplaceOffer({
          offerId: offerId!,
          actorId: sellerId,
          action: 'Accept',
        }),
      ).toBe(false);
      const transactionId = await respondToMarketplaceOffer({
        offerId: offerId!,
        actorId: buyerId,
        action: 'Accept',
      });
      expect(typeof transactionId).toBe('string');
      const id = transactionId as string;
      expect(
        (await getPaymentCheckoutTransaction(id, buyerId))?.amountMinor,
      ).toBe(1500);
      expect(await completeMarketplaceTransaction(id, buyerId)).toBeNull();
      expect((await reservePaymentCheckout(id, buyerId))?.amountMinor).toBe(
        1500,
      );
      expect(
        await completeMarketplaceTransaction(id, buyerId, 'Cancel'),
      ).toBeNull();
      await upsertPaymentRecord({
        transactionId: id,
        providerPaymentId: 'session_test',
        status: 'Pending',
        amountMinor: 1500,
        currency: 'USD',
        idempotencyKey: `test-${id}`,
      });
      await expect(
        processPaymentEvent({
          providerEventId: `wrong-${id}`,
          eventType: 'checkout.session.completed',
          transactionId: id,
          providerSessionId: 'session_test',
          amountMinor: 1200,
          currency: 'usd',
          payload: {},
        }),
      ).rejects.toThrow();
      expect(
        await processPaymentEvent({
          providerEventId: `paid-${id}`,
          eventType: 'checkout.session.completed',
          transactionId: id,
          providerSessionId: 'session_test',
          amountMinor: 1500,
          currency: 'usd',
          payload: {},
        }),
      ).toBe(true);
      expect(await completeMarketplaceTransaction(id, buyerId)).toBe(
        'Confirmed',
      );
      expect(await completeMarketplaceTransaction(id, sellerId)).toBe(
        'Completed',
      );
      expect(
        await createMarketplaceReview({
          transactionId: id,
          reviewerId: buyerId,
          rating: 5,
          comment: 'Good',
        }),
      ).toEqual(expect.any(String));
      expect(
        await createMarketplaceReview({
          transactionId: id,
          reviewerId: 'outsider',
          rating: 5,
          comment: '',
        }),
      ).toBeNull();
    });

    it('does not complete a swap until both participants confirm', async () => {
      const requested = await createListing({
        sellerId,
        title: 'Requested book',
        price: 0,
        category: 'Books',
        condition: 'Good',
        tradeMode: 'Swap',
        swapWanted: 'Books',
        description: '',
        location: 'Manchester',
        images: [],
      });
      const offered = await createListing({
        sellerId: buyerId,
        title: 'Offered book',
        price: 8,
        category: 'Books',
        condition: 'Good',
        tradeMode: 'Sell',
        description: '',
        location: 'Manchester',
        images: [],
      });
      const offerId = await createMarketplaceOffer({
        listingId: requested.id,
        buyerId,
        offerType: 'Swap',
        amount: null,
        swapListingId: offered.id,
        message: '',
      });
      const transactionId = await respondToMarketplaceOffer({
        offerId: offerId!,
        actorId: sellerId,
        action: 'Accept',
      });
      expect(typeof transactionId).toBe('string');
      const id = transactionId as string;
      expect(
        (
          await pool!.query(
            'SELECT status FROM swaps WHERE transaction_id = $1',
            [id],
          )
        ).rows[0].status,
      ).not.toBe('Completed');
      expect(await completeMarketplaceTransaction(id, buyerId)).toBe(
        'Confirmed',
      );
      expect(await completeMarketplaceTransaction(id, sellerId)).toBe(
        'Completed',
      );
    });

    it('denies a suspended account direct row-level access', async () => {
      const client = await pool!.connect();
      const userId = `restricted-${randomUUID()}`;
      try {
        await client.query('BEGIN');
        await client.query(
          `CREATE OR REPLACE FUNCTION auth.uid() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.sub', true) $$`,
        );
        await client.query('CREATE ROLE zhelf_disposable_rls_test NOLOGIN');
        await client.query(
          'GRANT USAGE ON SCHEMA public, auth TO zhelf_disposable_rls_test',
        );
        await client.query(
          'GRANT SELECT ON users TO zhelf_disposable_rls_test',
        );
        await client.query(
          `INSERT INTO users (id, name) VALUES ($1, 'Restricted user')`,
          [userId],
        );
        await client.query(
          `SELECT set_config('request.jwt.claim.sub', $1, true)`,
          [userId],
        );
        await client.query('SET LOCAL ROLE zhelf_disposable_rls_test');
        expect(
          (await client.query('SELECT id FROM users WHERE id = $1', [userId]))
            .rowCount,
        ).toBe(1);
        await client.query('RESET ROLE');
        await client.query(
          'UPDATE users SET suspended_at = now() WHERE id = $1',
          [userId],
        );
        await client.query('SET LOCAL ROLE zhelf_disposable_rls_test');
        expect(
          (await client.query('SELECT id FROM users WHERE id = $1', [userId]))
            .rowCount,
        ).toBe(0);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });

    it('keeps precise listing and profile locations private', async () => {
      await pool!.query('UPDATE users SET location = $2 WHERE id = $1', [
        sellerId,
        '10 Private Road',
      ]);
      const listing = await createListing({
        sellerId,
        title: 'Private location',
        price: 5,
        category: 'Books',
        condition: 'Good',
        tradeMode: 'Sell',
        description: '',
        location: '10 Private Road',
        latitude: 51.5072,
        longitude: -0.1276,
        images: [],
      });
      const publicListing = await getListing(listing.id);
      expect(publicListing?.location).not.toContain('Private Road');
      expect(publicListing?.latitude).not.toBe(51.5072);
      expect((await getListing(listing.id, sellerId))?.location).toBe(
        '10 Private Road',
      );
      expect((await getListing(listing.id, buyerId))?.location).not.toContain(
        'Private Road',
      );
      expect((await getUser(sellerId))?.location).toBe('');
      expect((await getUser(sellerId, true))?.location).toBe('10 Private Road');
    });

    it('revokes direct API access to private listing locations', async () => {
      const client = await pool!.connect();
      try {
        await client.query('BEGIN');
        await client.query('CREATE ROLE authenticated NOLOGIN');
        await client.query('CREATE ROLE anon NOLOGIN');
        await client.query(
          'GRANT SELECT, INSERT, UPDATE, DELETE ON listings TO authenticated, anon',
        );
        const migration = readFileSync(
          new URL(
            '../../../../supabase/migrations/20261202000006_public_location_privacy.sql',
            import.meta.url,
          ),
          'utf8',
        );
        await client.query(migration);
        const privileges = await client.query(`SELECT
          has_column_privilege('authenticated', 'public.listings', 'location', 'SELECT') AS private_location,
          has_column_privilege('authenticated', 'public.listings', 'public_location', 'SELECT') AS public_location,
          has_table_privilege('authenticated', 'public.listings', 'INSERT') AS direct_insert`);
        expect(privileges.rows[0]).toEqual({
          private_location: false,
          public_location: true,
          direct_insert: false,
        });
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });

    it('keeps listing context private to conversation participants', async () => {
      const listing = await createListing({
        sellerId,
        title: 'Message context',
        price: 5,
        category: 'Books',
        condition: 'Good',
        tradeMode: 'Sell',
        description: '',
        location: 'Manchester',
        images: [],
      });
      const result = await createMessage({
        senderId: buyerId,
        receiverId: sellerId,
        text: 'Is it available?',
        listingId: listing.id,
      });
      expect(result).toBeTruthy();
      const conversation = await getConversation(
        result!.conversationId,
        sellerId,
      );
      expect(
        conversation?.messages.some(
          (message) =>
            message.listingId === listing.id &&
            message.listingTitle === 'Message context',
        ),
      ).toBe(true);
      expect(
        await getConversation(result!.conversationId, 'unrelated-user'),
      ).toBeNull();
      expect(
        await createMessage({
          senderId: buyerId,
          receiverId: sellerId,
          text: 'Hello',
          listingId: 'not-a-listing',
        }),
      ).toBeNull();
    });

    it('records unique daily views and only allows admins to feature listings', async () => {
      const adminId = `admin-${randomUUID()}`;
      await pool!.query(`INSERT INTO users (id, name) VALUES ($1, 'Admin')`, [
        adminId,
      ]);
      await pool!.query(
        `INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin')`,
        [adminId],
      );
      const listing = await createListing({
        sellerId,
        title: 'Featured book',
        price: 5,
        category: 'Books',
        condition: 'Good',
        tradeMode: 'Sell',
        description: '',
        location: 'Manchester',
        images: [],
      });
      await recordListingView(listing.id, buyerId);
      await recordListingView(listing.id, buyerId);
      expect(
        (
          await pool!.query(
            'SELECT COUNT(*)::int AS total FROM listing_views WHERE listing_id = $1 AND viewer_id = $2',
            [listing.id, buyerId],
          )
        ).rows[0].total,
      ).toBe(1);
      expect(await setListingFeatured(buyerId, listing.id, true)).toBe(false);
      expect(await setListingFeatured(adminId, listing.id, true)).toBe(true);
      const signals = await getDiscoverySignals(buyerId);
      expect(signals.featured).toContain(listing.id);
      expect(signals.popular).toContain(listing.id);
      expect(signals.interests).toContain('Books');
    });

    it('only lets administrators manage categories and enforces inactive categories', async () => {
      const adminId = `admin-${randomUUID()}`;
      const name = `Crafts ${randomUUID()}`;
      await pool!.query(`INSERT INTO users (id, name) VALUES ($1, 'Admin')`, [
        adminId,
      ]);
      await pool!.query(
        `INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin')`,
        [adminId],
      );
      expect(await manageCategory(buyerId, { name })).toBe(false);
      expect(await manageCategory(adminId, { name })).toBe(true);
      expect(await getActiveCategories()).toContain(name);
      const category = await pool!.query(
        'SELECT id FROM categories WHERE name = $1',
        [name],
      );
      expect(
        await manageCategory(adminId, {
          id: category.rows[0].id,
          active: false,
        }),
      ).toBe(true);
      expect(await getActiveCategories()).not.toContain(name);
      await expect(
        createListing({
          sellerId: buyerId,
          title: 'Inactive category item',
          price: 5,
          category: name,
          condition: 'Good',
          tradeMode: 'Sell',
          description: '',
          location: 'Manchester',
          images: [],
        }),
      ).rejects.toThrow('Listing category is unavailable');
    });

    it('requires a database role for administration and records moderation actions', async () => {
      const moderatorId = `moderator-${randomUUID()}`;
      const targetId = `target-${randomUUID()}`;
      await pool!.query(
        `INSERT INTO users (id, name) VALUES ($1, 'Moderator'), ($2, 'Target')`,
        [moderatorId, targetId],
      );
      await pool!.query(
        `INSERT INTO user_roles (user_id, role) VALUES ($1, 'moderator')`,
        [moderatorId],
      );
      expect(await getAdministrationOverview(buyerId)).toBeNull();
      expect(await suspendUser(buyerId, targetId, true)).toBe(false);
      expect(
        await createUserReport({
          reporterId: buyerId,
          reportedUserId: targetId,
          reason: 'Other',
          details: 'Test',
        }),
      ).toBe(true);
      const overview = await getAdministrationOverview(moderatorId);
      const report = overview?.userReports?.find(
        (item) => item.reported === 'Target',
      );
      expect(report).toBeTruthy();
      expect(await reviewUserReport(buyerId, report.id, 'Resolved')).toBe(
        false,
      );
      expect(await reviewUserReport(moderatorId, report.id, 'Resolved')).toBe(
        true,
      );
      expect(await suspendUser(moderatorId, targetId, true)).toBe(true);
      expect(await isRestrictedUser(targetId)).toBe(true);
      const listing = await createListing({
        sellerId: buyerId,
        title: 'Reported item',
        price: 5,
        category: 'Books',
        condition: 'Good',
        tradeMode: 'Sell',
        description: '',
        location: 'Manchester',
        images: [],
      });
      expect(
        await removeListingByModerator(moderatorId, listing.id, true),
      ).toBe(true);
      expect(await getListing(listing.id)).toBeNull();
      const reportId = await createListingReport({
        listingId: listing.id,
        reporterId: sellerId,
        reason: 'Other',
        details: 'Test',
      });
      expect(reportId).toBeTruthy();
      expect(
        await updateListingReportStatus({
          reportId: reportId!,
          moderatorId: buyerId,
          status: 'Resolved',
        }),
      ).toBe(false);
      expect(
        await updateListingReportStatus({
          reportId: reportId!,
          moderatorId,
          status: 'Resolved',
        }),
      ).toBe(true);
      const actions = await pool!.query(
        `SELECT action FROM audit_logs WHERE actor_id = $1`,
        [moderatorId],
      );
      expect(actions.rows.map((row) => row.action)).toEqual(
        expect.arrayContaining([
          'user_report.resolved',
          'user.suspended',
          'listing.removed',
          'listing_report.resolved',
        ]),
      );
    });
  },
);
