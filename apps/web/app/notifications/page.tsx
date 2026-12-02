'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

interface Preferences {
  inApp: boolean;
  email: boolean;
  push: boolean;
  offers: boolean;
  messages: boolean;
  swaps: boolean;
  transactions: boolean;
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch('/api/notifications');
    if (!response.ok) return;
    const body = await response.json();
    setNotifications(body.notifications ?? []);
    setPreferences(body.preferences ?? null);
  }

  useEffect(() => { load(); }, []);

  async function markRead(id?: string) {
    setBusy(true);
    await fetch(id ? `/api/notifications/${encodeURIComponent(id)}` : '/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? {} : { readAll: true }),
    });
    await load();
    setBusy(false);
  }

  async function savePreferences() {
    if (!preferences) return;
    setBusy(true);
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferences }),
    });
    setBusy(false);
  }

  function toggle(key: keyof Preferences) {
    setPreferences((current) => current ? { ...current, [key]: !current[key] } : current);
  }

  return (
    <main className='mx-auto min-h-screen max-w-5xl px-4 py-10 sm:px-6'>
      <header className='mb-8 flex flex-wrap items-end justify-between gap-4'>
        <div>
          <p className='text-sm font-semibold text-[#58741f]'>Updates</p>
          <h1 className='mt-1 text-3xl font-semibold text-slate-900'>Notifications</h1>
        </div>
        <button type='button' onClick={() => markRead()} disabled={busy || !notifications.some((item) => !item.readAt)} className='h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50'>Mark all read</button>
      </header>

      <div className='grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]'>
        <section className='rounded-xl border border-slate-200 bg-white'>
          {notifications.length ? notifications.map((item) => (
            <article key={item.id} className='flex gap-3 border-b border-slate-100 p-4 last:border-b-0'>
              <span className={`mt-1 size-2.5 shrink-0 rounded-full ${item.readAt ? 'bg-slate-300' : 'bg-[#c8ec55]'}`} aria-label={item.readAt ? 'Read' : 'Unread'} />
              <div className='min-w-0 flex-1'>
                {item.href ? <Link href={item.href} className='font-semibold text-slate-900 hover:text-[#58741f]'>{item.title}</Link> : <p className='font-semibold text-slate-900'>{item.title}</p>}
                {item.body ? <p className='mt-1 text-sm text-slate-600'>{item.body}</p> : null}
                <time className='mt-2 block text-xs text-slate-500' dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
              </div>
              {!item.readAt ? <button type='button' onClick={() => markRead(item.id)} disabled={busy} className='h-8 self-start rounded-md border border-slate-300 px-2 text-xs font-semibold text-slate-600'>Mark read</button> : null}
            </article>
          )) : <p className='p-6 text-sm text-slate-600'>No notifications yet.</p>}
        </section>

        {preferences ? (
          <aside className='h-fit rounded-xl border border-slate-200 bg-white p-5'>
            <h2 className='font-semibold text-slate-900'>Preferences</h2>
            <div className='mt-4 grid gap-3'>
              {(['inApp', 'email', 'push', 'offers', 'messages', 'swaps', 'transactions'] as (keyof Preferences)[]).map((key) => (
                <label key={key} className='flex items-center justify-between gap-3 text-sm capitalize text-slate-700'>
                  {key === 'inApp' ? 'In-app' : key}
                  <input type='checkbox' checked={preferences[key]} onChange={() => toggle(key)} />
                </label>
              ))}
            </div>
            <button type='button' onClick={savePreferences} disabled={busy} className='mt-5 h-10 w-full rounded-lg bg-[#c8ec55] text-sm font-semibold text-[#18201f] disabled:opacity-60'>Save preferences</button>
          </aside>
        ) : null}
      </div>
    </main>
  );
}
