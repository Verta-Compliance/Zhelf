'use client';

import Link from 'next/link';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Text } from '@fluentui/react-text';
import type { Listing, ListingCategory } from '@zhelf/shared';
import SavedListingButton from './saved-listing-button';
import { distanceKm, normalizeCoordinates } from '../src/lib/geo';

export type DiscoveryFilters = {
  q?: string;
  category?: string;
  type?: string;
  condition?: string;
  subcategory?: string;
  minPrice?: string;
  maxPrice?: string;
  location?: string;
  sort?: string;
  lat?: string;
  lng?: string;
  radius?: string;
};

export default function ListingBrowser({
  listings,
  savedListingIds,
  authenticated,
  initialCategory,
  initialType,
  filters,
  children,
}: {
  listings: Listing[];
  savedListingIds: string[];
  authenticated: boolean;
  initialCategory: 'All categories' | ListingCategory;
  initialType: string;
  filters: DiscoveryFilters;
  children?: ReactNode;
}) {
  const [page, setPage] = useState(1);
  const search = (filters.q ?? '').trim().toLocaleLowerCase();
  const subcategory = (filters.subcategory ?? '').trim().toLocaleLowerCase();
  const location = (filters.location ?? '').trim().toLocaleLowerCase();
  const near = filters.lat && filters.lng ? normalizeCoordinates(filters.lat, filters.lng) : null;
  const radius = [10, 25, 50, 100].includes(Number(filters.radius)) ? Number(filters.radius) : 25;
  const minPrice = filters.minPrice && Number.isFinite(Number(filters.minPrice)) ? Number(filters.minPrice) : null;
  const maxPrice = filters.maxPrice && Number.isFinite(Number(filters.maxPrice)) ? Number(filters.maxPrice) : null;

  const filteredListings = listings.filter((listing) => {
    const matchesSearch = !search || [listing.title, listing.description, listing.location, listing.seller.name, listing.tradeMode, listing.swapWanted].join(' ').toLocaleLowerCase().includes(search);
    const matchesType = initialType === 'All types' || listing.tradeMode === initialType || (listing.tradeMode === 'Sell or swap' && (initialType === 'Sell' || initialType === 'Swap'));
    const matchesDistance = !near || (listing.latitude !== null && listing.longitude !== null && distanceKm(near, { latitude: listing.latitude, longitude: listing.longitude }) <= radius);
    return matchesSearch &&
      (initialCategory === 'All categories' || listing.category === initialCategory) &&
      (!filters.condition || listing.condition === filters.condition) &&
      (!subcategory || (listing.subcategory ?? '').toLocaleLowerCase().includes(subcategory)) &&
      matchesType &&
      (minPrice === null || listing.price >= minPrice) &&
      (maxPrice === null || listing.price <= maxPrice) &&
      (!location || listing.location.toLocaleLowerCase().includes(location)) &&
      matchesDistance;
  }).sort((first, second) => {
    if (filters.sort === 'Price low to high') return first.price - second.price;
    if (filters.sort === 'Price high to low') return second.price - first.price;
    if (filters.sort === 'Relevance' && search) {
      const firstMatch = first.title.toLocaleLowerCase().includes(search) ? 1 : 0;
      const secondMatch = second.title.toLocaleLowerCase().includes(search) ? 1 : 0;
      if (firstMatch !== secondMatch) return secondMatch - firstMatch;
    }
    return Date.parse(second.createdAt) - Date.parse(first.createdAt);
  });
  const hasFilters = Boolean(search || initialCategory !== 'All categories' || initialType !== 'All types' || filters.condition || subcategory || minPrice !== null || maxPrice !== null || location || near || filters.sort);
  const pageSize = 24;
  const pageCount = Math.max(1, Math.ceil(filteredListings.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleListings = filteredListings.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <>
      {!hasFilters ? children : null}
      <div className='browse-results' aria-live='polite'>
        <Text className='discovery-muted'>{filteredListings.length} {filteredListings.length === 1 ? 'listing' : 'listings'}</Text>
        {hasFilters ? <Link href='/#listings' className='inline-flex min-h-11 items-center text-sm font-semibold text-[#d2ef77] hover:text-white'>Clear filters</Link> : null}
      </div>
      {filteredListings.length ? (
        <div className='grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9 lg:grid-cols-3 xl:grid-cols-4'>
          {visibleListings.map((listing) => (
            <article key={listing.id} className='group flex min-w-0 flex-col overflow-hidden rounded-md border border-[#303832] bg-[#1a211c]'>
              <div className='relative aspect-4/5 overflow-hidden bg-[#2b332d]'>
                <Link href={`/listings/${listing.id}`} tabIndex={-1} aria-hidden='true' className='block h-full w-full'>
                  {listing.images[0] ? <img src={listing.images[0]} alt='' className='h-full w-full object-cover transition-transform duration-300 motion-reduce:transition-none group-hover:scale-[1.03]' /> : <span className='flex h-full items-center justify-center text-sm font-semibold text-[#c0c9bd]'>Zhelf</span>}
                </Link>
                <span className='absolute left-3 top-3 max-w-[calc(100%-4.5rem)] truncate rounded-full bg-[#18201f]/90 px-2.5 py-1 text-xs font-semibold text-white shadow-sm backdrop-blur'>{listing.category}</span>
                <div className='absolute right-3 top-3'><SavedListingButton listingId={listing.id} initiallySaved={savedListingIds.includes(listing.id)} authenticated={authenticated} /></div>
                <span className={`absolute bottom-3 left-3 rounded-full px-2.5 py-1 text-xs font-semibold ${listing.status === 'Available' ? 'bg-[#c8ec55] text-[#18201f]' : listing.status === 'Sold' ? 'bg-rose-100 text-rose-800' : 'bg-white/95 text-slate-700'}`}>{listing.status}</span>
              </div>
              <div className='flex flex-1 flex-col p-3 sm:p-4'>
                <div className='flex items-start justify-between gap-3'>
                  <h3 className='line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-5 text-white sm:text-base sm:leading-6'><Link href={`/listings/${listing.id}`} className='rounded-sm transition-colors hover:text-[#c8ec55]'>{listing.title}</Link></h3>
                  <span className='shrink-0 text-sm font-bold text-white sm:text-base'>{listing.tradeMode === 'Swap' ? 'Swap' : listing.tradeMode === 'Give' ? 'Free' : `$${listing.price}`}</span>
                </div>
                <p className='mt-2 flex min-w-0 items-center gap-1.5 truncate text-xs text-[#b8c2b9] sm:text-sm'><span>{listing.condition}</span><span aria-hidden='true'>·</span><MapPin className='size-3.5 shrink-0' aria-hidden='true' /><span className='truncate'>{listing.location}</span></p>
                {listing.tradeMode !== 'Sell' && listing.swapWanted ? <p className='mt-2 line-clamp-2 text-sm text-[#b8c2b9]'>Wants: {listing.swapWanted}</p> : null}
                <div className='mt-auto flex flex-wrap items-center justify-between gap-2 pt-3'><span className='text-xs font-semibold uppercase text-[#c8ec55]'>{listing.tradeMode}</span><Link href={`/listings/${listing.id}`} className='inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-white transition-colors hover:text-[#c8ec55] sm:text-sm'>View details <ArrowRight className='size-4' aria-hidden='true' /></Link></div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className='browse-empty'>
          <Search className='mb-2 size-6 text-[#c8ec55]' aria-hidden='true' />
          <Text weight='semibold'>{hasFilters ? 'No matches this time.' : 'Nothing here just yet.'}</Text>
          <Text className='discovery-muted'>{hasFilters ? 'Try another search or broaden your filters.' : 'Be the first to share something with your community.'}</Text>
          <Link href={hasFilters ? '/#listings' : '/sell'} className='mt-2 inline-flex min-h-11 items-center rounded-md bg-[#c8ec55] px-4 text-sm font-semibold text-[#18201f]'>{hasFilters ? 'Clear filters' : 'Share an item'} <ArrowRight className='ml-2 size-4' aria-hidden='true' /></Link>
        </div>
      )}
      {pageCount > 1 ? <nav className='mt-8 flex items-center justify-center gap-4 text-sm text-white' aria-label='Listing pages'><button type='button' disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className='rounded-md border border-white/30 px-3 py-2 disabled:opacity-40'>Previous</button><span>Page {currentPage} of {pageCount}</span><button type='button' disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)} className='rounded-md border border-white/30 px-3 py-2 disabled:opacity-40'>Next</button></nav> : null}
    </>
  );
}
