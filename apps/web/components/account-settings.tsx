'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  removeListingImages,
  uploadListingImages,
} from '../src/lib/supabase/storage';

export default function AccountSettings({
  name,
  location,
  bio,
  avatar,
  countryCode,
  preferredCurrency,
}: {
  name: string;
  location: string;
  bio: string;
  avatar: string;
  countryCode: string;
  preferredCurrency: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    const form = new FormData(event.currentTarget);
    const photo = form.get('photo');
    let uploadedPaths: string[] = [];
    try {
      const uploaded =
        photo instanceof File && photo.size
          ? await uploadListingImages([photo])
          : null;
      uploadedPaths = uploaded?.paths ?? [];
      const response = await fetch('/api/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(form.get('name') ?? ''),
          location: String(form.get('location') ?? ''),
          bio: String(form.get('bio') ?? ''),
          countryCode: String(form.get('countryCode') ?? ''),
          preferredCurrency: String(form.get('preferredCurrency') ?? 'USD'),
          avatar: uploaded?.urls[0] ?? avatar,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (uploadedPaths.length)
          await removeListingImages(uploadedPaths).catch(() => undefined);
        setFeedback(
          body?.error?.message || 'Account settings could not be saved.',
        );
      } else {
        setFeedback('Account settings saved.');
        router.refresh();
      }
    } catch (error) {
      if (uploadedPaths.length)
        await removeListingImages(uploadedPaths).catch(() => undefined);
      setFeedback(
        error instanceof Error
          ? error.message
          : 'Account settings could not be saved.',
      );
    }
    setBusy(false);
  }

  async function removeAccount() {
    if (
      !window.confirm(
        'Delete your Zhelf account? This soft-deletes your profile and activity.',
      )
    )
      return;
    setBusy(true);
    const response = await fetch('/api/account', { method: 'DELETE' });
    if (response.ok) {
      router.replace('/auth');
      router.refresh();
    } else {
      const body = await response.json().catch(() => null);
      setFeedback(body?.error?.message || 'The account could not be deleted.');
      setBusy(false);
    }
  }

  return (
    <section className='rounded-xl border border-slate-200 bg-white p-5 sm:p-6'>
      <h2 className='text-xl font-semibold text-slate-900'>Account settings</h2>
      <form
        className='mt-5 grid gap-4'
        onSubmit={save}
      >
        <label className='grid gap-2 text-sm font-medium text-slate-700'>
          Profile photo
          <input
            name='photo'
            type='file'
            accept='image/jpeg,image/png,image/webp,image/gif'
          />
        </label>
        <label className='grid gap-2 text-sm font-medium text-slate-700'>
          Display name
          <input
            name='name'
            defaultValue={name}
            minLength={2}
            maxLength={80}
            required
            className='h-11 rounded-lg border border-slate-300 px-3'
          />
        </label>
        <label className='grid gap-2 text-sm font-medium text-slate-700'>
          Location
          <input
            name='location'
            defaultValue={location}
            maxLength={160}
            className='h-11 rounded-lg border border-slate-300 px-3'
          />
        </label>
        <label className='grid gap-2 text-sm font-medium text-slate-700'>
          About
          <textarea
            name='bio'
            defaultValue={bio}
            maxLength={500}
            className='min-h-24 rounded-lg border border-slate-300 px-3 py-2'
          />
        </label>
        <div className='grid grid-cols-2 gap-3'>
          <label className='grid gap-2 text-sm font-medium text-slate-700'>
            Country
            <input
              name='countryCode'
              defaultValue={countryCode}
              maxLength={2}
              placeholder='GB'
              className='h-11 rounded-lg border border-slate-300 px-3 uppercase'
            />
          </label>
          <label className='grid gap-2 text-sm font-medium text-slate-700'>
            Currency
            <input
              name='preferredCurrency'
              defaultValue={preferredCurrency}
              minLength={3}
              maxLength={3}
              required
              className='h-11 rounded-lg border border-slate-300 px-3 uppercase'
            />
          </label>
        </div>
        <div className='flex flex-wrap gap-3 border-t border-slate-100 pt-4'>
          <button
            type='submit'
            disabled={busy}
            className='h-10 rounded-lg bg-[#c8ec55] px-4 text-sm font-semibold text-[#18201f] disabled:opacity-60'
          >
            Save settings
          </button>
          <button
            type='button'
            onClick={removeAccount}
            disabled={busy}
            className='h-10 rounded-lg border border-red-300 px-4 text-sm font-semibold text-red-700'
          >
            Delete account
          </button>
        </div>
        {feedback ? (
          <p
            role='status'
            className='text-sm text-slate-600'
          >
            {feedback}
          </p>
        ) : null}
      </form>
    </section>
  );
}
