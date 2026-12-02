'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@fluentui/react-button';
import type { MarketplaceTransaction } from '@zhelf/shared';
import api from '../../src/api';

export default function TransactionActions({
  transaction,
  currentUserId,
}: {
  transaction: MarketplaceTransaction;
  currentUserId: string;
}) {
  const router = useRouter();
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('Item not received');
  const [disputeDetails, setDisputeDetails] = useState('');
  const [disputeSent, setDisputeSent] = useState(false);
  const revieweeName =
    transaction.buyerId === currentUserId
      ? transaction.sellerName
      : transaction.buyerName;

  async function complete() {
    setBusy(true);
    setError(null);
    try {
      await api.completeMarketplaceTransaction(transaction.id, 'Complete');
      router.refresh();
    } catch (completeError) {
      setError(
        completeError instanceof Error
          ? completeError.message
          : 'Unable to complete transaction.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.createMarketplaceReview({
        transactionId: transaction.id,
        rating: Number(rating),
        comment,
      });
      router.refresh();
    } catch (reviewError) {
      setError(
        reviewError instanceof Error
          ? reviewError.message
          : 'Unable to submit review.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/payments/checkout/${encodeURIComponent(transaction.id)}`,
        {
          method: 'POST',
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          body?.error?.message || 'Payment checkout unavailable.',
        );
      if (body?.url) window.location.assign(body.url);
    } catch (paymentError) {
      setError(
        paymentError instanceof Error
          ? paymentError.message
          : 'Payment checkout unavailable.',
      );
      setBusy(false);
    }
  }

  async function submitDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/disputes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transactionId: transaction.id,
          reason: disputeReason,
          details: disputeDetails,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(body?.error?.message || 'Unable to report dispute.');
      setDisputeSent(true);
    } catch (disputeError) {
      setError(
        disputeError instanceof Error
          ? disputeError.message
          : 'Unable to report dispute.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await api.completeMarketplaceTransaction(transaction.id, 'Cancel');
      router.refresh();
    } catch (cancelError) {
      setError(
        cancelError instanceof Error
          ? cancelError.message
          : 'Unable to cancel transaction.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (transaction.status === 'Pending') {
    const confirmedByMe =
      transaction.buyerId === currentUserId
        ? Boolean(transaction.buyerConfirmedAt)
        : Boolean(transaction.sellerConfirmedAt);
    return (
      <div className='grid gap-3'>
        {transaction.transactionType === 'Purchase' &&
        transaction.buyerId === currentUserId ? (
          <Button
            appearance='secondary'
            onClick={pay}
            disabled={busy || !transaction.amount}
          >
            {busy ? 'Opening...' : 'Pay securely'}
          </Button>
        ) : null}
        <Button
          appearance='primary'
          onClick={complete}
          disabled={busy || confirmedByMe}
        >
          {busy
            ? 'Updating...'
            : confirmedByMe
              ? 'Already confirmed'
              : 'Confirm completion'}
        </Button>
        <Button
          appearance='secondary'
          onClick={cancel}
          disabled={busy || confirmedByMe}
        >
          Cancel transaction
        </Button>
        {error ? (
          <p
            role='alert'
            className='status-banner error'
          >
            {error}
          </p>
        ) : null}
        <form
          className='grid gap-2 border-t border-slate-200 pt-3'
          onSubmit={submitDispute}
        >
          <label className='grid gap-1 text-xs font-medium text-slate-700'>
            Dispute reason
            <select
              value={disputeReason}
              onChange={(event) => setDisputeReason(event.target.value)}
            >
              <option>Item not received</option>
              <option>Item not as described</option>
              <option>Payment issue</option>
              <option>Other</option>
            </select>
          </label>
          <textarea
            value={disputeDetails}
            onChange={(event) => setDisputeDetails(event.target.value)}
            maxLength={4000}
            placeholder='Add details for moderators.'
            className='min-h-20 rounded-md border border-slate-300 p-2 text-sm'
          />
          <Button
            appearance='transparent'
            type='submit'
            disabled={busy || disputeSent}
          >
            {disputeSent ? 'Dispute reported' : 'Report dispute'}
          </Button>
        </form>
      </div>
    );
  }

  if (transaction.status !== 'Completed') return null;
  if (transaction.reviewedByMe)
    return <p className='muted'>You reviewed this transaction.</p>;

  return (
    <form
      className='review-form'
      onSubmit={submitReview}
    >
      <label>
        <span>Rate {revieweeName}</span>
        <select
          value={rating}
          onChange={(event) => setRating(event.target.value)}
        >
          <option value='5'>5 · Excellent</option>
          <option value='4'>4 · Good</option>
          <option value='3'>3 · Okay</option>
          <option value='2'>2 · Poor</option>
          <option value='1'>1 · Bad</option>
        </select>
      </label>
      <label>
        <span>Review</span>
        <textarea
          maxLength={2000}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </label>
      {error ? (
        <p
          role='alert'
          className='status-banner error'
        >
          {error}
        </p>
      ) : null}
      <Button
        appearance='secondary'
        type='submit'
        disabled={busy}
      >
        {busy ? 'Submitting...' : 'Submit review'}
      </Button>
    </form>
  );
}
