import Image from 'next/image';
import Link from 'next/link';
import type { ListingCategory } from '@zhelf/shared';
import { createSupabaseServerClient } from '../src/lib/supabase/server';

import {
  getActiveCategories,
  getDiscoverySignals,
  getListings,
  getSavedListingIds,
} from '../src/server/database';
import ListingBrowser, { type DiscoveryFilters } from '../components/listing-browser';
import DiscoveryRail from '../components/discovery-rail';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<DiscoveryFilters>;
}) {
  const filters = await searchParams;
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const listings = await getListings();
  const categories = await getActiveCategories();
  const signals = await getDiscoverySignals(session?.user.id);
  const savedListingIds = session
    ? await getSavedListingIds(session.user.id)
    : [];
  const initialCategory: 'All categories' | ListingCategory =
    filters.category && categories.includes(filters.category)
      ? filters.category
      : 'All categories';
  const initialType = ['Sell', 'Swap', 'Give'].includes(filters.type ?? '')
    ? filters.type!
    : 'All types';
  const byId = new Map(listings.map((listing) => [listing.id, listing]));
  const selectIds = (ids: string[]) =>
    ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const recommendations = signals.interests.length
    ? listings.filter(
        (listing) =>
          signals.interests.includes(listing.category) &&
          listing.seller.id !== session?.user.id,
      )
    : listings;
  const browsing = Boolean(filters.q || filters.category || filters.type || filters.condition || filters.subcategory || filters.minPrice || filters.maxPrice || filters.location || filters.sort || (filters.lat && filters.lng));

  return (
    <main className='discovery-page'>
      <section className='relative isolate flex min-h-80 items-center overflow-hidden bg-[#2c332c] sm:min-h-96'>
        <Image
          src='https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1920&q=85'
          alt='Clothing displayed on a rail'
          fill
          priority
          sizes='100vw'
          className='absolute inset-0 -z-10 object-cover object-center'
        />
        <div className='absolute inset-0 -z-10 bg-black/45' aria-hidden='true' />
        <div className='mx-auto w-full max-w-7xl px-5 py-12 sm:px-6 lg:px-8'>
          <p className='mb-3 text-xs font-bold uppercase text-[#d9f683]'>Good things keep going</p>
          <h1 className='text-5xl font-extrabold text-white sm:text-6xl'>Zhelf<span className='text-[#c8ec55]'>.</span></h1>
          <p className='mt-4 max-w-md text-lg leading-7 text-white sm:text-xl'>Make room for something new to you.</p>
          <Link href='/sell' className='mt-6 inline-flex min-h-12 items-center rounded-md bg-[#c8ec55] px-6 text-sm font-bold text-[#18201f] hover:bg-[#b7dc44]'>List an item</Link>
        </div>
      </section>
      <section
        id='listings'
        className='mx-auto max-w-7xl px-4 pb-24 pt-7 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8'
      >
        <div className='mb-2 flex items-end justify-between gap-4'>
          <div>
            <p className='mb-2 text-xs font-bold uppercase text-[#c8ec55]'>
              Good things keep going
            </p>
            <h2 className='text-2xl font-bold text-white sm:text-3xl'>
              Discover on Zhelf
            </h2>
          </div>
        </div>

        <ListingBrowser
          key={JSON.stringify(filters)}
          listings={listings}
          savedListingIds={savedListingIds}
          authenticated={Boolean(session)}
          initialCategory={initialCategory}
          initialType={initialType}
          filters={filters}
        >
          {!browsing ? (
            <div className='mt-7'>
              <DiscoveryRail
                title='Featured listings'
                listings={selectIds(signals.featured)}
                href='/#listings'
              />
              <DiscoveryRail
                title='Recently added'
                listings={listings}
                href='/#listings'
              />
              <DiscoveryRail
                title='Recommended for you'
                listings={recommendations}
                href='/#listings'
              />
              <DiscoveryRail
                title='Free items'
                listings={listings.filter(
                  (listing) => listing.tradeMode === 'Give',
                )}
                href='/?type=Give#listings'
              />
              <DiscoveryRail
                title='Available to swap'
                listings={listings.filter(
                  (listing) =>
                    listing.tradeMode === 'Swap' ||
                    listing.tradeMode === 'Sell or swap',
                )}
                href='/?type=Swap#listings'
              />
              <DiscoveryRail
                title='Books'
                listings={listings.filter(
                  (listing) => listing.category === 'Books',
                )}
                href='/?category=Books#listings'
              />
              <DiscoveryRail
                title='Clothing'
                listings={listings.filter(
                  (listing) => listing.category === 'Clothing',
                )}
                href='/?category=Clothing#listings'
              />
              <DiscoveryRail
                title='Popular listings'
                listings={selectIds(signals.popular)}
                href='/#listings'
              />
            </div>
          ) : null}
        </ListingBrowser>
      </section>
    </main>
  );
}
