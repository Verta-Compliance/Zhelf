import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/server/database', () => ({
  processPaymentEvent: vi.fn(),
}));

import { processPaymentEvent } from '../../../../src/server/database';
import { POST } from './route';

const secret = 'test-webhook-secret';

function signedRequest(event: unknown, valid = true): Request {
  const body = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', valid ? secret : 'wrong-secret')
    .update(`${timestamp}.${body}`)
    .digest('hex');
  return new Request('http://localhost/api/payments/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': `t=${timestamp},v1=${signature}` },
    body,
  });
}

function event(paymentStatus: string) {
  return {
    id: 'evt_test',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test',
        amount_total: 2500,
        currency: 'usd',
        payment_status: paymentStatus,
        metadata: { transaction_id: 'transaction_test' },
      },
    },
  };
}

describe('payment webhook', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('rejects invalid signatures', async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
    const response = await POST(signedRequest(event('paid'), false));
    expect(response.status).toBe(400);
    expect(processPaymentEvent).not.toHaveBeenCalled();
  });

  it('does not mark an unpaid checkout paid', async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
    const response = await POST(signedRequest(event('unpaid')));
    expect(response.status).toBe(200);
    expect(processPaymentEvent).not.toHaveBeenCalled();
  });

  it('passes the signed session and amount to payment verification', async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
    const response = await POST(signedRequest(event('paid')));
    expect(response.status).toBe(200);
    expect(processPaymentEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        transactionId: 'transaction_test',
        providerSessionId: 'cs_test',
        amountMinor: 2500,
        currency: 'usd',
      }),
    );
  });
});
