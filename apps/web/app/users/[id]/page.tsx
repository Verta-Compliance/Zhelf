import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Package, Star } from 'lucide-react';
import { getPublicProfile } from '../../../src/server/database';
import ReportUser from './report-user';

export const dynamic = 'force-dynamic';

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await getPublicProfile(id);
  if (!profile) notFound();
  const { user, activity, reviews, listings } = profile;
  return (
    <main className='mx-auto max-w-7xl px-4 py-8 sm:px-6'>
      <header className='flex flex-wrap items-start gap-5 border-b border-slate-200 pb-7'>
        {user.avatar ? (
          <img
            src={user.avatar}
            alt=''
            className='size-20 rounded-full object-cover'
          />
        ) : (
          <span className='grid size-20 place-items-center rounded-full bg-[#edf8c8] text-2xl font-semibold text-[#58741f]'>
            {user.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className='min-w-0 flex-1'>
          <h1 className='text-3xl font-semibold text-slate-900'>{user.name}</h1>
          <p className='mt-2 text-sm text-slate-500'>
            Member since{' '}
            {new Date(activity.created_at).toLocaleDateString('en-GB', {
              month: 'long',
              year: 'numeric',
            })}
          </p>
          {activity.country_code ? (
            <p className='mt-1 text-sm text-slate-500'>
              {String(activity.country_code).trim()}
            </p>
          ) : null}
          {user.bio ? (
            <p className='mt-3 max-w-2xl whitespace-pre-line text-sm text-slate-700'>
              {user.bio}
            </p>
          ) : null}
          <ReportUser userId={user.id} />
        </div>
      </header>
      <section
        aria-label='Marketplace activity'
        className='grid grid-cols-2 gap-4 border-b border-slate-200 py-6 sm:grid-cols-5'
      >
        {(
          [
            ['Listings', listings.length],
            ['Sold', activity.sold],
            ['Given away', activity.given],
            ['Swaps', activity.swaps],
            ['Rating', user.rating.toFixed(1)],
          ] as const
        ).map(([label, count]) => (
          <div key={label}>
            <p className='text-sm text-slate-500'>{label}</p>
            <p className='mt-1 text-xl font-semibold'>{count}</p>
          </div>
        ))}
      </section>
      <section className='py-8'>
        <h2 className='text-xl font-semibold'>Listings</h2>
        {listings.length ? (
          <div className='mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4'>
            {listings.map((listing) => (
              <Link
                key={listing.id}
                href={`/listings/${listing.id}`}
                className='overflow-hidden rounded-md border border-slate-200'
              >
                {listing.images[0] ? (
                  <img
                    src={listing.images[0]}
                    alt=''
                    className='aspect-square w-full object-cover'
                  />
                ) : (
                  <span className='grid aspect-square place-items-center bg-slate-100'>
                    <Package aria-hidden='true' />
                  </span>
                )}
                <span className='block p-3 text-sm font-semibold'>
                  {listing.title}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className='mt-4 text-sm text-slate-500'>No listings yet.</p>
        )}
      </section>
      <section className='border-t border-slate-200 py-8'>
        <h2 className='text-xl font-semibold'>Reviews</h2>
        {reviews.length ? (
          <div className='mt-4 divide-y divide-slate-100'>
            {reviews.map((review) => (
              <article
                key={review.id}
                className='py-4 text-sm'
              >
                <p className='flex items-center gap-2 font-semibold'>
                  {review.reviewer}
                  <Star
                    className='size-4 fill-[#c8ec55] text-[#58741f]'
                    aria-hidden='true'
                  />
                  {review.rating}
                </p>
                {review.comment ? (
                  <p className='mt-2 whitespace-pre-line text-slate-700'>
                    {review.comment}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <p className='mt-4 text-sm text-slate-500'>No reviews yet.</p>
        )}
      </section>
    </main>
  );
}
