'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@fluentui/react-button';
import type { Listing, MarketplaceOffer } from '@zhelf/shared';
import api from '../../src/api';

export default function OfferActions({
  offer,
  currentUserId,
  counterListings = [],
}: {
  offer: MarketplaceOffer;
  currentUserId: string;
  counterListings?: Listing[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [counterMode, setCounterMode] = useState(false);
  const [counterAmount, setCounterAmount] = useState(
    String(offer.amount ?? ''),
  );
  const [counterMessage, setCounterMessage] = useState('');
  const [counterListingId, setCounterListingId] = useState(
    offer.swapListingId ?? counterListings[0]?.id ?? '',
  );
  const isSeller = offer.sellerId === currentUserId;
  const canRespond = offer.counteredBySeller ? !isSeller : isSeller;

  async function act(action: 'Accept' | 'Decline' | 'Withdraw' | 'Counter') {
    setBusy(true);
    setError(null);
    try {
      const result =
        action === 'Counter'
          ? await api.updateMarketplaceOffer(
              offer.id,
              action,
              offer.offerType === 'Purchase'
                ? Number(counterAmount)
                : undefined,
              counterMessage,
              offer.offerType === 'Swap' ? counterListingId : undefined,
            )
          : await api.updateMarketplaceOffer(offer.id, action);
      if (result.transactionId) {
        router.push('/transactions');
      } else {
        router.refresh();
      }
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Unable to update offer.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (offer.status !== 'Pending') {
    return offer.transactionId ? (
      <Link
        href='/transactions'
        className='view-link'
      >
        View transaction
      </Link>
    ) : null;
  }

  return (
    <div>
      <div className='listing-actions'>
        {canRespond ? (
          <>
            <Button
              appearance='primary'
              onClick={() => act('Accept')}
              disabled={busy}
            >
              {busy ? 'Updating...' : 'Accept'}
            </Button>
            {isSeller &&
            (offer.offerType === 'Purchase' || offer.offerType === 'Swap') ? (
              <Button
                appearance='secondary'
                onClick={() => setCounterMode((value) => !value)}
                disabled={busy}
              >
                Counter
              </Button>
            ) : null}
            <Button
              appearance='secondary'
              onClick={() => act('Decline')}
              disabled={busy}
            >
              Decline
            </Button>
          </>
        ) : !isSeller ? (
          <Button
            appearance='secondary'
            onClick={() => act('Withdraw')}
            disabled={busy}
          >
            Withdraw offer
          </Button>
        ) : (
          <p className='muted'>Waiting for the other user to respond.</p>
        )}
      </div>
      {counterMode && isSeller ? (
        <div className='mt-3 grid max-w-xs gap-2 rounded-lg border border-[#dde3dc] p-3'>
          {offer.offerType === 'Purchase' ? (
            <label className='mb-0 grid gap-1 text-xs font-semibold text-slate-700'>
              Counter amount
              <input
                type='number'
                min='0.01'
                step='0.01'
                value={counterAmount}
                onChange={(event) => setCounterAmount(event.target.value)}
              />
            </label>
          ) : (
            <label className='mb-0 grid gap-1 text-xs font-semibold text-slate-700'>
              Requested item
              <select
                value={counterListingId}
                onChange={(event) => setCounterListingId(event.target.value)}
              >
                {counterListings.map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                  >
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className='mb-0 grid gap-1 text-xs font-semibold text-slate-700'>
            Message
            <textarea
              value={counterMessage}
              maxLength={2000}
              onChange={(event) => setCounterMessage(event.target.value)}
            />
          </label>
          <Button
            appearance='primary'
            onClick={() => act('Counter')}
            disabled={
              busy ||
              (offer.offerType === 'Purchase'
                ? !Number(counterAmount)
                : !counterListingId)
            }
          >
            Send counter
          </Button>
        </div>
      ) : null}
      {error ? (
        <p
          role='alert'
          className='status-banner error'
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
