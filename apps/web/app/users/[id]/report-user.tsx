'use client';

import { useState, type FormEvent } from 'react';

export default function ReportUser({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/user-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportedUserId: userId,
          reason: form.get('reason'),
          details: form.get('details'),
        }),
      });
      const result = await response.json();
      setMessage(
        response.ok
          ? 'Report submitted.'
          : result?.error?.message || 'Report could not be submitted.',
      );
      if (response.ok) setOpen(false);
    } catch {
      setMessage('Report could not be submitted.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className='mt-4'>
      <button
        type='button'
        className='text-sm font-semibold text-slate-600 underline'
        onClick={() => setOpen(!open)}
      >
        Report user
      </button>
      {open ? (
        <form
          onSubmit={submit}
          className='mt-3 grid max-w-sm gap-3'
        >
          <label className='grid gap-1 text-sm'>
            Reason
            <select
              name='reason'
              className='rounded-md border border-slate-300 p-2'
            >
              <option>Harassment</option>
              <option>Fraud or scam</option>
              <option>Other</option>
            </select>
          </label>
          <label className='grid gap-1 text-sm'>
            Details
            <textarea
              name='details'
              maxLength={4000}
              className='rounded-md border border-slate-300 p-2'
            />
          </label>
          <button
            disabled={busy}
            className='rounded-md bg-[#c8ec55] px-3 py-2 text-sm font-semibold'
          >
            Submit report
          </button>
        </form>
      ) : null}
      {message ? (
        <p
          role='status'
          className='mt-2 text-sm text-slate-600'
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
