import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createSupabaseServerClient } from '../../src/lib/supabase/server';
import { getAdministrationOverview } from '../../src/server/database';
import {
  updateCategory,
  updateFeaturedListing,
  updateListingRemoval,
  updateUserReport,
  updateUserSuspension,
} from './actions';

export const dynamic = 'force-dynamic';

export default async function AdministrationPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect('/auth');
  const overview = await getAdministrationOverview(user.id);
  if (!overview) notFound();

  const button =
    'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100';
  return (
    <main className='mx-auto max-w-7xl px-4 py-8 sm:px-6'>
      <header className='flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5'>
        <div>
          <p className='text-sm font-semibold text-[#58741f]'>
            Marketplace operations
          </p>
          <h1 className='mt-1 text-3xl font-semibold text-slate-900'>
            Administration
          </h1>
        </div>
        <Link
          href='/moderation/reports'
          className={button}
        >
          Review listing reports
        </Link>
      </header>
      <section
        aria-label='Marketplace summary'
        className='grid grid-cols-2 gap-4 border-b border-slate-200 py-6 sm:grid-cols-4'
      >
        {(
          [
            ['Users', overview.totals.users],
            ['Available listings', overview.totals.listings],
            ['Completed transactions', overview.totals.completed],
            ['Open listing reports', overview.totals.reports],
          ] as const
        ).map(([label, count]) => (
          <div key={label}>
            <p className='text-sm text-slate-500'>{label}</p>
            <p className='mt-1 text-2xl font-semibold text-slate-900'>
              {count}
            </p>
          </div>
        ))}
      </section>
      <nav
        className='flex flex-wrap gap-5 border-b border-slate-200 py-4 text-sm font-semibold text-[#58741f]'
        aria-label='Administration sections'
      >
        <a href='#users'>Users</a>
        <a href='#listings'>Listings</a>
        <a href='#categories'>Categories</a>
        <a href='#reports'>User reports</a>
        <a href='#transactions'>Transactions</a>
        <a href='#audit'>Audit history</a>
      </nav>
      <section
        id='users'
        className='border-b border-slate-200 py-7'
      >
        <h2 className='text-xl font-semibold'>Users</h2>
        <div className='mt-3 divide-y divide-slate-100'>
          {overview.users.map((item) => (
            <div
              key={item.id}
              className='flex flex-wrap items-center justify-between gap-3 py-3 text-sm'
            >
              <div>
                <p className='font-semibold'>{item.name}</p>
                <p className='text-slate-500'>
                  {item.role}
                  {item.suspended_at ? ' · Suspended' : ''}
                </p>
              </div>
              {item.role === 'user' && item.id !== user.id ? (
                <form action={updateUserSuspension}>
                  <input
                    type='hidden'
                    name='id'
                    value={item.id}
                  />
                  <input
                    type='hidden'
                    name='suspended'
                    value={item.suspended_at ? 'false' : 'true'}
                  />
                  <button className={button}>
                    {item.suspended_at ? 'Restore' : 'Suspend'}
                  </button>
                </form>
              ) : null}
            </div>
          ))}
        </div>
      </section>
      <section
        id='listings'
        className='border-b border-slate-200 py-7'
      >
        <h2 className='text-xl font-semibold'>Listings</h2>
        <div className='mt-3 divide-y divide-slate-100'>
          {overview.listings.map((item) => (
            <div
              key={item.id}
              className='flex flex-wrap items-center justify-between gap-3 py-3 text-sm'
            >
              <div>
                <p className='font-semibold'>{item.title}</p>
                <p className='text-slate-500'>
                  {item.seller} · {item.removed_at ? 'Removed' : item.status}
                </p>
              </div>
              <div className='flex gap-2'>
                {overview.canManageCategories &&
                overview.featuredAvailable &&
                !item.removed_at ? (
                  <form action={updateFeaturedListing}>
                    <input
                      type='hidden'
                      name='id'
                      value={item.id}
                    />
                    <input
                      type='hidden'
                      name='featured'
                      value={item.featured ? 'false' : 'true'}
                    />
                    <button className={button}>
                      {item.featured ? 'Unfeature' : 'Feature'}
                    </button>
                  </form>
                ) : null}
                <form action={updateListingRemoval}>
                  <input
                    type='hidden'
                    name='id'
                    value={item.id}
                  />
                  <input
                    type='hidden'
                    name='removed'
                    value={item.removed_at ? 'false' : 'true'}
                  />
                  <button className={button}>
                    {item.removed_at ? 'Restore' : 'Remove'}
                  </button>
                </form>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section
        id='categories'
        className='border-b border-slate-200 py-7'
      >
        <h2 className='text-xl font-semibold'>Categories</h2>
        {overview.categories === null ? (
          <p className='mt-3 text-sm text-slate-500'>
            The category catalog requires the database migration.
          </p>
        ) : (
          <>
            {overview.canManageCategories ? (
              <form
                action={updateCategory}
                className='mt-4 flex flex-wrap gap-2'
              >
                <label
                  className='sr-only'
                  htmlFor='category-name'
                >
                  New category
                </label>
                <input
                  id='category-name'
                  name='name'
                  required
                  maxLength={80}
                  placeholder='New category'
                  className='min-w-0 rounded-md border border-slate-300 px-3 py-2 text-sm'
                />
                <button className={button}>Add category</button>
              </form>
            ) : null}
            <div className='mt-3 divide-y divide-slate-100'>
              {overview.categories.map((category) => (
                <div
                  key={category.id}
                  className='flex items-center justify-between gap-3 py-3 text-sm'
                >
                  <span>
                    {category.name}{' '}
                    <span className='text-slate-500'>
                      · {category.active ? 'Active' : 'Inactive'}
                    </span>
                  </span>
                  {overview.canManageCategories ? (
                    <form action={updateCategory}>
                      <input
                        type='hidden'
                        name='id'
                        value={category.id}
                      />
                      <input
                        type='hidden'
                        name='active'
                        value={category.active ? 'false' : 'true'}
                      />
                      <button className={button}>
                        {category.active ? 'Deactivate' : 'Activate'}
                      </button>
                    </form>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      <section
        id='reports'
        className='border-b border-slate-200 py-7'
      >
        <h2 className='text-xl font-semibold'>Reported users</h2>
        {overview.userReports === null ? (
          <p className='mt-3 text-sm text-slate-500'>
            User reports are unavailable until the database migration is
            applied.
          </p>
        ) : overview.userReports.length ? (
          <div className='mt-3 divide-y divide-slate-100'>
            {overview.userReports.map((report) => (
              <article
                key={report.id}
                className='flex flex-wrap items-start justify-between gap-3 py-3 text-sm'
              >
                <div>
                  <p className='font-semibold'>
                    {report.reported} · {report.reason}
                  </p>
                  <p className='text-slate-500'>
                    Reported by {report.reporter} · {report.status}
                  </p>
                  {report.details ? (
                    <p className='mt-2'>{report.details}</p>
                  ) : null}
                </div>
                {report.status === 'Open' ? (
                  <div className='flex gap-2'>
                    {(['Resolved', 'Dismissed'] as const).map((status) => (
                      <form
                        action={updateUserReport}
                        key={status}
                      >
                        <input
                          type='hidden'
                          name='id'
                          value={report.id}
                        />
                        <input
                          type='hidden'
                          name='status'
                          value={status}
                        />
                        <button className={button}>
                          {status === 'Resolved' ? 'Resolve' : 'Dismiss'}
                        </button>
                      </form>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className='mt-3 text-sm text-slate-500'>No user reports.</p>
        )}
      </section>
      <section
        id='transactions'
        className='border-b border-slate-200 py-7'
      >
        <h2 className='text-xl font-semibold'>Transactions</h2>
        <div className='mt-3 divide-y divide-slate-100'>
          {overview.transactions.map((item) => (
            <div
              key={item.id}
              className='flex flex-wrap justify-between gap-2 py-3 text-sm'
            >
              <span className='font-semibold'>{item.title}</span>
              <span className='text-slate-500'>
                {item.transaction_type} · {item.status}
                {item.amount != null ? ` · ${item.amount}` : ''}
              </span>
            </div>
          ))}
        </div>
      </section>
      <section
        id='audit'
        className='py-7'
      >
        <h2 className='text-xl font-semibold'>Audit history</h2>
        <div className='mt-3 divide-y divide-slate-100'>
          {overview.audit.map((item) => (
            <div
              key={item.id}
              className='flex flex-wrap justify-between gap-2 py-3 text-sm'
            >
              <span>
                {item.actor} · {item.action} · {item.entity_type}
              </span>
              <time className='text-slate-500'>
                {new Date(item.created_at).toLocaleString('en-GB')}
              </time>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
