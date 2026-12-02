import type { ListingCategory } from '@zhelf/shared';
import { createSupabaseServerClient } from '../src/lib/supabase/server';

import {
  getActiveCategories,
  getDiscoverySignals,
  getListings,
  getSavedListingIds,
} from '../src/server/database';
import ListingBrowser from '../components/listing-browser';
import DiscoveryRail from '../components/discovery-rail';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; type?: string }>;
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
  const browsing = Boolean(filters.q || filters.category || filters.type);

  return (
    <main className='discovery-page'>
      <section
        id='listings'
        className='mx-auto max-w-7xl px-4 pb-24 pt-7 sm:px-6 sm:pb-16 sm:pt-10 lg:px-8'
      >
        <div className='mb-2 flex items-end justify-between gap-4'>
          <div>
            <p className='mb-2 text-xs font-bold uppercase text-[#c8ec55]'>
              Good things keep going
            </p>
            <h1 className='text-2xl font-bold text-white sm:text-3xl'>
              Discover on Zhelf
            </h1>
          </div>
        </div>

        <ListingBrowser
          key={`${filters.q ?? ''}:${initialCategory}:${initialType}`}
          listings={listings}
          categories={categories}
          savedListingIds={savedListingIds}
          authenticated={Boolean(session)}
          initialSearch={filters.q ?? ''}
          initialCategory={initialCategory}
          initialType={initialType}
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
