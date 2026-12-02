import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '../../../../../src/lib/supabase/server';
import {
  reservePaymentCheckout,
  upsertPaymentRecord,
} from '../../../../../src/server/database';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json(
      {
        error: {
          code: 'PAYMENTS_NOT_CONFIGURED',
          message: 'Stripe is not configured.',
        },
      },
      { status: 503 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json(
      { error: { code: 'AUTH_REQUIRED', message: 'Sign in to pay.' } },
      { status: 401 },
    );
  }

  const { id } = await params;
  const transaction = await reservePaymentCheckout(id, user.id);
  if (!transaction || transaction.status !== 'Pending') {
    return NextResponse.json(
      {
        error: {
          code: 'NOT_FOUND',
          message: 'Eligible purchase transaction not found.',
        },
      },
      { status: 404 },
    );
  }
  if (!transaction.amountMinor || transaction.amountMinor <= 0) {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_PAYMENT',
          message: 'Transaction amount is invalid.',
        },
      },
      { status: 400 },
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const form = new URLSearchParams({
    mode: 'payment',
    success_url: `${baseUrl}/transactions?payment=success`,
    cancel_url: `${baseUrl}/transactions?payment=cancelled`,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': transaction.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(transaction.amountMinor),
    'line_items[0][price_data][product_data][name]': transaction.listingTitle,
    'metadata[transaction_id]': transaction.id,
  });

  const stripeResponse = await fetch(
    'https://api.stripe.com/v1/checkout/sessions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `stripe-checkout-${transaction.id}`,
      },
      body: form,
    },
  );
  if (!stripeResponse.ok) {
    const message = await stripeResponse.text().catch(() => '');
    console.error('Stripe checkout failed.', stripeResponse.status, message);
    return NextResponse.json(
      {
        error: {
          code: 'PAYMENT_PROVIDER_ERROR',
          message: 'Payment provider rejected the checkout.',
        },
      },
      { status: 502 },
    );
  }

  const session = (await stripeResponse.json()) as { id: string; url: string };
  await upsertPaymentRecord({
    transactionId: transaction.id,
    providerPaymentId: session.id,
    status: 'Pending',
    amountMinor: transaction.amountMinor,
    currency: transaction.currency,
    idempotencyKey: `stripe-checkout-${transaction.id}`,
  });

  return NextResponse.json({ url: session.url });
}
