import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({
  query: vi.fn(),
  clientQuery: vi.fn(),
  release: vi.fn(),
}));

vi.mock('pg', () => ({
  Pool: class {
    query = database.query;
    connect = vi.fn(async () => ({
      query: database.clientQuery,
      release: database.release,
    }));
  },
}));

let completeMarketplaceTransaction: typeof import('./database').completeMarketplaceTransaction;
let getPaymentCheckoutTransaction: typeof import('./database').getPaymentCheckoutTransaction;
let replyToConversation: typeof import('./database').replyToConversation;
let respondToMarketplaceOffer: typeof import('./database').respondToMarketplaceOffer;

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost/test');
  ({
    completeMarketplaceTransaction,
    getPaymentCheckoutTransaction,
    replyToConversation,
    respondToMarketplaceOffer,
  } = await import('./database'));
});

beforeEach(() => {
  vi.clearAllMocks();
  database.query.mockResolvedValue({ rows: [], rowCount: 0 });
  database.clientQuery.mockResolvedValue({ rows: [], rowCount: 0 });
});

describe('marketplace workflow boundaries', () => {
  it('refuses to complete an unpaid purchase', async () => {
    database.clientQuery.mockImplementation(async (sql: string) =>
      sql.includes('FROM transactions') && sql.includes('FOR UPDATE')
        ? {
            rows: [
              {
                id: 'transaction',
                buyer_id: 'buyer',
                seller_id: 'seller',
                transaction_type: 'Purchase',
                status: 'Pending',
                payment_confirmed: false,
              },
            ],
            rowCount: 1,
          }
        : { rows: [], rowCount: 0 },
    );
    expect(
      await completeMarketplaceTransaction('transaction', 'buyer'),
    ).toBeNull();
    expect(
      database.clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes('UPDATE transactions'),
      ),
    ).toBe(false);
    expect(database.clientQuery).toHaveBeenCalledWith('ROLLBACK');
  });

  it('uses the transaction amount for checkout', async () => {
    database.query.mockResolvedValue({
      rows: [
        {
          id: 'transaction',
          buyer_id: 'buyer',
          seller_id: 'seller',
          listing_title: 'Item',
          amount_minor: 1250,
          currency: 'USD',
          status: 'Pending',
        },
      ],
      rowCount: 1,
    });
    expect(
      (await getPaymentCheckoutTransaction('transaction', 'buyer'))
        ?.amountMinor,
    ).toBe(1250);
    expect(database.query.mock.calls[0][0]).toContain('ROUND(t.amount * 100)');
  });

  it('refuses cancellation while a payment is active', async () => {
    database.clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM transactions') && sql.includes('FOR UPDATE'))
        return {
          rows: [
            {
              id: 'transaction',
              buyer_id: 'buyer',
              seller_id: 'seller',
              transaction_type: 'Purchase',
              status: 'Pending',
            },
          ],
          rowCount: 1,
        };
      if (sql.includes('SELECT status FROM payments'))
        return { rows: [{ status: 'Paid' }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    expect(
      await completeMarketplaceTransaction('transaction', 'buyer', 'Cancel'),
    ).toBeNull();
    expect(
      database.clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes('UPDATE transactions'),
      ),
    ).toBe(false);
  });

  it('refuses replies between blocked users', async () => {
    database.clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM conversations'))
        return { rows: [{ receiver_id: 'recipient' }], rowCount: 1 };
      if (sql.includes('FROM user_blocks')) return { rows: [{}], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    expect(
      await replyToConversation({
        conversationId: 'conversation',
        senderId: 'sender',
        text: 'Hello',
      }),
    ).toBeNull();
    expect(
      database.clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO messages'),
      ),
    ).toBe(false);
  });

  it('lets the buyer accept a seller counter while preserving the original seller', async () => {
    database.clientQuery.mockImplementation(async (sql: string) => {
      if (sql.includes('FOR UPDATE OF o, l'))
        return {
          rows: [
            {
              id: 'offer',
              seller_id: 'seller',
              buyer_id: 'buyer',
              listing_id: 'listing',
              offer_type: 'Purchase',
              amount: 12.5,
              status: 'Pending',
              listing_status: 'Available',
              counter_of: 'offer',
            },
          ],
          rowCount: 1,
        };
      return { rows: [], rowCount: 0 };
    });
    expect(
      await respondToMarketplaceOffer({
        offerId: 'offer',
        actorId: 'buyer',
        action: 'Accept',
      }),
    ).toEqual(expect.any(String));
    const insert = database.clientQuery.mock.calls.find(([sql]) =>
      String(sql).includes('INSERT INTO transactions'),
    );
    expect(insert?.[1]).toEqual(
      expect.arrayContaining(['buyer', 'seller', 12.5]),
    );
  });

  it('does not let the seller accept their own counter', async () => {
    database.clientQuery.mockImplementation(async (sql: string) =>
      sql.includes('FOR UPDATE OF o, l')
        ? {
            rows: [
              {
                seller_id: 'seller',
                buyer_id: 'buyer',
                status: 'Pending',
                counter_of: 'offer',
              },
            ],
            rowCount: 1,
          }
        : { rows: [], rowCount: 0 },
    );
    expect(
      await respondToMarketplaceOffer({
        offerId: 'offer',
        actorId: 'seller',
        action: 'Accept',
      }),
    ).toBe(false);
    expect(
      database.clientQuery.mock.calls.some(([sql]) =>
        String(sql).includes('INSERT INTO transactions'),
      ),
    ).toBe(false);
  });
});
