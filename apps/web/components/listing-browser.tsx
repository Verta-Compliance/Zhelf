'use client';

import Link from 'next/link';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { useDeferredValue, useState, type ReactNode } from 'react';
import { Button } from '@fluentui/react-button';
import { Text } from '@fluentui/react-text';
import type { Listing, ListingCategory, ListingCondition } from '@zhelf/shared';
import SavedListingButton from './saved-listing-button';
import {
  distanceKm,
  normalizeCoordinates,
  type Coordinates,
} from '../src/lib/geo';

type CategoryFilter = 'All categories' | ListingCategory;
type ConditionFilter = 'Any condition' | ListingCondition;

export default function ListingBrowser({
  listings,
  categories,
  savedListingIds,
  authenticated,
  initialSearch,
  initialCategory,
  initialType,
  children,
}: {
  listings: Listing[];
  categories: string[];
  savedListingIds: string[];
  authenticated: boolean;
  initialSearch: string;
  initialCategory: CategoryFilter;
  initialType: string;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [category, setCategory] = useState<CategoryFilter>(initialCategory);
  const [condition, setCondition] = useState<ConditionFilter>('Any condition');
  const [subcategory, setSubcategory] = useState('');
  const [tradeMode, setTradeMode] = useState(initialType);
  const [minimumPrice, setMinimumPrice] = useState('');
  const [maximumPrice, setMaximumPrice] = useState('');
  const [location, setLocation] = useState('');
  const [sort, setSort] = useState('Newest');
  const [page, setPage] = useState(1);
  const [near, setNear] = useState<Coordinates | null>(null);
  const [radius, setRadius] = useState(25);
  const [locationError, setLocationError] = useState('');
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase());

  const filteredListings = listings
    .filter((listing) => {
      const matchesSearch =
        !deferredSearch ||
        [
          listing.title,
          listing.description,
          listing.location,
          listing.seller.name,
          listing.tradeMode,
          listing.swapWanted,
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(deferredSearch);
      const matchesCategory =
        category === 'All categories' || listing.category === category;
      const matchesCondition =
        condition === 'Any condition' || listing.condition === condition;
      const matchesSubcategory =
        !subcategory.trim() ||
        (listing.subcategory ?? '')
          .toLocaleLowerCase()
          .includes(subcategory.trim().toLocaleLowerCase());
      const matchesType =
        tradeMode === 'All types' ||
        listing.tradeMode === tradeMode ||
        (listing.tradeMode === 'Sell or swap' &&
          (tradeMode === 'Sell' || tradeMode === 'Swap'));
      const matchesPrice =
        (minimumPrice === '' || listing.price >= Number(minimumPrice)) &&
        (maximumPrice === '' || listing.price <= Number(maximumPrice));
      const matchesLocation =
        !location.trim() ||
        listing.location
          .toLocaleLowerCase()
          .includes(location.trim().toLocaleLowerCase());
      const matchesDistance =
        !near ||
        (listing.latitude !== null &&
          listing.longitude !== null &&
          distanceKm(near, {
            latitude: listing.latitude,
            longitude: listing.longitude,
          }) <= radius);

      return (
        matchesSearch &&
        matchesCategory &&
        matchesSubcategory &&
        matchesCondition &&
        matchesType &&
        matchesPrice &&
        matchesLocation &&
        matchesDistance
      );
    })
    .sort((first, second) => {
      if (sort === 'Price low to high') return first.price - second.price;
      if (sort === 'Price high to low') return second.price - first.price;
      if (sort === 'Relevance' && deferredSearch) {
        const firstMatch = first.title
          .toLocaleLowerCase()
          .includes(deferredSearch)
          ? 1
          : 0;
        const secondMatch = second.title
          .toLocaleLowerCase()
          .includes(deferredSearch)
          ? 1
          : 0;
        if (firstMatch !== secondMatch) return secondMatch - firstMatch;
      }
      return Date.parse(second.createdAt) - Date.parse(first.createdAt);
    });
  const pageSize = 24;
  const pageCount = Math.max(1, Math.ceil(filteredListings.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleListings = filteredListings.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const hasFilters = Boolean(
    search ||
    deferredSearch ||
    category !== 'All categories' ||
    subcategory ||
    condition !== 'Any condition' ||
    tradeMode !== 'All types' ||
    minimumPrice ||
    maximumPrice ||
    location ||
    near,
  );

  function clearFilters() {
    setSearch('');
    setCategory('All categories');
    setCondition('Any condition');
    setSubcategory('');
    setTradeMode('All types');
    setMinimumPrice('');
    setMaximumPrice('');
    setLocation('');
    setNear(null);
    setLocationError('');
    setPage(1);
  }

  function findNearby() {
    if (!navigator.geolocation) {
      setLocationError('Location is unavailable.');
      return;
    }
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setNear(
          normalizeCoordinates(
            position.coords.latitude,
            position.coords.longitude,
          ),
        );
        setPage(1);
      },
      () => setLocationError('Location permission was not available.'),
    );
  }

  return (
    <>
      <div className='browse-controls'>
        <label className='browse-search'>
          <span>Search listings</span>
          <input
            type='search'
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder='Title, details, seller, or location'
            className='discovery-input'
          />
        </label>
        <div className='browse-filters'>
          <label>
            <span>Category</span>
            <select
              value={category}
              className='discovery-input'
              onChange={(event) => {
                setCategory(event.target.value as CategoryFilter);
                setPage(1);
              }}
            >
              <option>All categories</option>
              {categories.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Condition</span>
            <select
              value={condition}
              className='discovery-input'
              onChange={(event) => {
                setCondition(event.target.value as ConditionFilter);
                setPage(1);
              }}
            >
              <option>Any condition</option>
              <option>Like New</option>
              <option>Good</option>
              <option>Acceptable</option>
              <option>Used</option>
            </select>
          </label>
          <label>
            <span>Type</span>
            <select
              className='discovery-input'
              value={tradeMode}
              onChange={(event) => {
                setTradeMode(event.target.value);
                setPage(1);
              }}
            >
              <option>All types</option>
              <option>Sell</option>
              <option>Swap</option>
              <option value='Give'>Free</option>
            </select>
          </label>
          <label>
            <span>Subcategory</span>
            <input
              className='discovery-input'
              value={subcategory}
              onChange={(event) => {
                setSubcategory(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <span>Minimum price</span>
            <input
              className='discovery-input'
              type='number'
              min='0'
              value={minimumPrice}
              onChange={(event) => {
                setMinimumPrice(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <span>Maximum price</span>
            <input
              className='discovery-input'
              type='number'
              min='0'
              value={maximumPrice}
              onChange={(event) => {
                setMaximumPrice(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <span>Location</span>
            <input
              className='discovery-input'
              value={location}
              onChange={(event) => {
                setLocation(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <span>Sort by</span>
            <select
              className='discovery-input'
              value={sort}
              onChange={(event) => {
                setSort(event.target.value);
                setPage(1);
              }}
            >
              <option>Newest</option>
              <option>Relevance</option>
              <option>Price low to high</option>
              <option>Price high to low</option>
            </select>
          </label>
          {near ? (
            <label>
              <span>Distance</span>
              <select
                className='discovery-input'
                value={radius}
                onChange={(event) => {
                  setRadius(Number(event.target.value));
                  setPage(1);
                }}
              >
                <option value={10}>10 km</option>
                <option value={25}>25 km</option>
                <option value={50}>50 km</option>
                <option value={100}>100 km</option>
              </select>
            </label>
          ) : null}
        </div>
      </div>

      <div
        className='category-shortcuts'
        aria-label='Quick category filters'
      >
        {(
          ['All categories', ...categories.slice(0, 6)] as CategoryFilter[]
        ).map((name) => (
          <button
            key={name}
            type='button'
            aria-pressed={category === name}
            onClick={() => {
              setCategory(name);
              setPage(1);
            }}
          >
            {name === 'All categories' ? 'All' : name}
          </button>
        ))}
        <button
          type='button'
          aria-pressed={tradeMode === 'Swap'}
          onClick={() => {
            setTradeMode(tradeMode === 'Swap' ? 'All types' : 'Swap');
            setPage(1);
          }}
        >
          Swap
        </button>
        <button
          type='button'
          aria-pressed={tradeMode === 'Give'}
          onClick={() => {
            setTradeMode(tradeMode === 'Give' ? 'All types' : 'Give');
            setPage(1);
          }}
        >
          Free
        </button>
        <button
          type='button'
          aria-pressed={Boolean(near)}
          onClick={() => (near ? setNear(null) : findNearby())}
        >
          <MapPin
            className='mr-1 inline size-4'
            aria-hidden='true'
          />
          Nearby
        </button>
      </div>
      {locationError ? (
        <p
          role='status'
          className='text-sm text-white'
        >
          {locationError}
        </p>
      ) : null}
      {!hasFilters ? children : null}

      <div
        className='browse-results'
        aria-live='polite'
      >
        <Text className='discovery-muted'>
          {filteredListings.length}{' '}
          {filteredListings.length === 1 ? 'listing' : 'listings'}
        </Text>
        {hasFilters ? (
          <button
            type='button'
            className='min-h-11 text-sm font-semibold text-[#d2ef77] hover:text-white'
            onClick={clearFilters}
          >
            Clear filters
          </button>
        ) : null}
      </div>

      {filteredListings.length ? (
        <div className='grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-5 sm:gap-y-9 lg:grid-cols-3 xl:grid-cols-4'>
          {visibleListings.map((listing) => (
            <article
              key={listing.id}
              className='group flex min-w-0 flex-col overflow-hidden rounded-md border border-[#303832] bg-[#1a211c]'
            >
              <div className='relative aspect-4/5 overflow-hidden bg-[#2b332d]'>
                <Link
                  href={`/listings/${listing.id}`}
                  tabIndex={-1}
                  aria-hidden='true'
                  className='block h-full w-full'
                >
                  {listing.images[0] ? (
                    <img
                      src={listing.images[0]}
                      alt=''
                      className='h-full w-full object-cover transition-transform duration-300 motion-reduce:transition-none group-hover:scale-[1.03]'
                    />
                  ) : (
                    <span className='flex h-full items-center justify-center text-sm font-semibold text-[#c0c9bd]'>
                      Zhelf
                    </span>
                  )}
                </Link>
                <span className='absolute left-3 top-3 max-w-[calc(100%-4.5rem)] truncate rounded-full bg-[#18201f]/90 px-2.5 py-1 text-xs font-semibold text-white shadow-sm backdrop-blur'>
                  {listing.category}
                </span>
                <div className='absolute right-3 top-3'>
                  <SavedListingButton
                    listingId={listing.id}
                    initiallySaved={savedListingIds.includes(listing.id)}
                    authenticated={authenticated}
                  />
                </div>
                <span
                  className={`absolute bottom-3 left-3 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    listing.status === 'Available'
                      ? 'bg-[#c8ec55] text-[#18201f]'
                      : listing.status === 'Sold'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-white/95 text-slate-700'
                  }`}
                >
                  {listing.status}
                </span>
              </div>

              <div className='flex flex-1 flex-col p-3 sm:p-4'>
                <div className='flex items-start justify-between gap-3'>
                  <h3 className='line-clamp-2 min-w-0 flex-1 text-sm font-semibold leading-5 text-white sm:text-base sm:leading-6'>
                    <Link
                      href={`/listings/${listing.id}`}
                      className='rounded-sm transition-colors hover:text-[#c8ec55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8ec55]'
                    >
                      {listing.title}
                    </Link>
                  </h3>
                  <span className='shrink-0 text-sm font-bold text-white sm:text-base'>
                    {listing.tradeMode === 'Swap'
                      ? 'Swap'
                      : listing.tradeMode === 'Give'
                        ? 'Free'
                        : `$${listing.price}`}
                  </span>
                </div>
                <p className='mt-2 flex min-w-0 items-center gap-1.5 truncate text-xs text-[#b8c2b9] sm:text-sm'>
                  <span>{listing.condition}</span>
                  <span aria-hidden='true'>·</span>
                  <MapPin
                    className='size-3.5 shrink-0'
                    aria-hidden='true'
                  />
                  <span className='truncate'>{listing.location}</span>
                </p>
                <div className='mt-2'>
                  {listing.tradeMode !== 'Sell' && listing.swapWanted ? (
                    <p className='line-clamp-2 text-sm text-[#b8c2b9]'>
                      Wants: {listing.swapWanted}
                    </p>
                  ) : null}
                </div>
                <div className='mt-auto flex flex-wrap items-center justify-between gap-2 pt-3'>
                  <span className='text-xs font-semibold uppercase text-[#c8ec55]'>
                    {listing.tradeMode}
                  </span>
                  <Link
                    href={`/listings/${listing.id}`}
                    className='inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-white transition-colors hover:text-[#c8ec55] sm:text-sm'
                  >
                    View details
                    <ArrowRight
                      className='size-4'
                      aria-hidden='true'
                    />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className='browse-empty'>
          <Search
            className='mb-2 size-6 text-[#c8ec55]'
            aria-hidden='true'
          />
          <Text weight='semibold'>
            {hasFilters ? 'No matches this time.' : 'Nothing here just yet.'}
          </Text>
          <Text className='discovery-muted'>
            {hasFilters
              ? 'Try another search or broaden your filters.'
              : 'Be the first to share something with your community.'}
          </Text>
          {hasFilters ? (
            <Button
              appearance='secondary'
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : (
            <Link
              href='/sell'
              className='mt-2 inline-flex min-h-11 items-center rounded-md bg-[#c8ec55] px-4 text-sm font-semibold text-[#18201f]'
            >
              Share an item{' '}
              <ArrowRight
                className='ml-2 size-4'
                aria-hidden='true'
              />
            </Link>
          )}
        </div>
      )}
      {pageCount > 1 ? (
        <nav
          className='mt-8 flex items-center justify-center gap-4 text-sm text-white'
          aria-label='Listing pages'
        >
          <button
            type='button'
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
            className='rounded-md border border-white/30 px-3 py-2 disabled:opacity-40'
          >
            Previous
          </button>
          <span>
            Page {currentPage} of {pageCount}
          </span>
          <button
            type='button'
            disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}
            className='rounded-md border border-white/30 px-3 py-2 disabled:opacity-40'
          >
            Next
          </button>
        </nav>
      ) : null}
    </>
  );
}
