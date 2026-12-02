import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { processPaymentEvent } from '../../../../src/server/database';

function verifyStripeSignature(
  payload: string,
  signature: string,
  secret: string,
): boolean {
  const parts = signature.split(',');
  const timestamp = parts.find((part) => part.startsWith('t='))?.slice(2);
  const signatures = parts
    .filter((part) => part.startsWith('v1='))
    .map((part) => part.slice(3));
  if (!timestamp || !signatures.length) return false;

  const age = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (!Number.isFinite(age) || age < -300 || age > 300) return false;

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest();
  return signatures.some((value) => {
    const actual = Buffer.from(value, 'hex');
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  });
}

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      {
        error: {
          code: 'PAYMENTS_NOT_CONFIGURED',
          message: 'Stripe webhook secret is not configured.',
        },
      },
      { status: 503 },
    );
  }

  const payload = await request.text();
  const signature = request.headers.get('stripe-signature') || '';
  if (!verifyStripeSignature(payload, signature, secret)) {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_SIGNATURE',
          message: 'Invalid Stripe signature.',
        },
      },
      { status: 400 },
    );
  }

  const event = JSON.parse(payload) as {
    id: string;
    type: string;
    data?: { object?: Record<string, unknown> };
  };
  const object = event.data?.object ?? {};
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  const transactionId =
    typeof metadata.transaction_id === 'string' ? metadata.transaction_id : '';
  const supported = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
  ];
  if (!supported.includes(event.type) || !transactionId) {
    return NextResponse.json({ received: true });
  }
  if (
    event.type === 'checkout.session.completed' &&
    object.payment_status !== 'paid'
  ) {
    return NextResponse.json({ received: true });
  }
  if (
    typeof object.id !== 'string' ||
    typeof object.amount_total !== 'number' ||
    typeof object.currency !== 'string'
  ) {
    return NextResponse.json(
      { error: { code: 'INVALID_EVENT', message: 'Invalid checkout event.' } },
      { status: 400 },
    );
  }

  await processPaymentEvent({
    providerEventId: event.id,
    eventType: event.type,
    transactionId,
    providerSessionId: object.id,
    amountMinor: object.amount_total,
    currency: object.currency,
    payload: event as unknown as Record<string, unknown>,
  });
  return NextResponse.json({ received: true });
}
