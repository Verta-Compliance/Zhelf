'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'next/navigation';
import { ChevronDown, MapPin, Search, X } from 'lucide-react';
import { normalizeCoordinates, type Coordinates } from '../src/lib/geo';

const controlClass = 'h-11 w-full rounded-md border border-[#d6ddd4] bg-white px-3 text-sm text-[#18201f]';
const labelClass = 'mb-0 grid gap-2 text-sm font-semibold text-[#354139]';

function SearchParamsSync({ onChange }: { onChange: (query: string) => void }) {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  useEffect(() => onChange(query), [query, onChange]);
  return null;
}

export default function HeaderSearchPanel({ categories }: { categories: readonly string[] }) {
  const [query, setQuery] = useState('');
  const searchParams = new URLSearchParams(query);
  const [open, setOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [near, setNear] = useState<Coordinates | null>(null);
  const [locationError, setLocationError] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(query);
    const latitude = params.get('lat');
    const longitude = params.get('lng');
    setNear(latitude && longitude ? normalizeCoordinates(latitude, longitude) : null);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
      if (event.key !== 'Tab' || !panelRef.current) return;
      const controls = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), a[href]',
      );
      const visible = Array.from(controls).filter((control) => control.getClientRects().length > 0);
      const first = visible[0];
      const last = visible[visible.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus();
    };
  }, [open]);

  function findNearby() {
    if (!navigator.geolocation) {
      setLocationError('Location is unavailable.');
      return;
    }
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      (position) => setNear(normalizeCoordinates(position.coords.latitude, position.coords.longitude)),
      () => setLocationError('Location permission was not available.'),
    );
  }

  return (
    <>
    <Suspense fallback={null}><SearchParamsSync onChange={setQuery} /></Suspense>
    <button ref={triggerRef} type='button' className='flex size-10 items-center justify-center rounded-lg text-slate-800 hover:bg-[#f1f4ef]' aria-label='Search listings' aria-expanded={open} aria-controls='header-search-panel' title='Search listings' onClick={() => setOpen(true)}>
      <Search className='size-5' aria-hidden='true' />
    </button>
    {open && typeof document !== 'undefined' ? createPortal(
      <div className='fixed inset-0 z-100'>
        <button type='button' className='absolute inset-0 h-full w-full cursor-default bg-black/50' aria-label='Close search panel' tabIndex={-1} onClick={() => setOpen(false)} />
        <aside ref={panelRef} id='header-search-panel' role='dialog' aria-modal='true' aria-labelledby='header-search-title' className='search-sidebar absolute inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto bg-white p-5 text-[#18201f] shadow-2xl sm:p-7'>
          <div className='mb-7 flex items-center justify-between gap-4'>
            <div><p className='text-sm font-semibold text-[#526c19]'>Marketplace</p><h2 id='header-search-title' className='mt-1 text-xl font-bold'>Search listings</h2></div>
            <button type='button' className='flex size-10 items-center justify-center rounded-md hover:bg-[#f1f4ef]' onClick={() => setOpen(false)} aria-label='Close search panel'><X className='size-5' aria-hidden='true' /></button>
          </div>
          <form key={query} action='/#listings' method='get' role='search'>
            <div className='grid h-12 min-w-0 grid-cols-[1.65fr_1fr] overflow-hidden rounded-lg border border-[#354139] bg-white focus-within:ring-2 focus-within:ring-[#708f1f]'>
              <label className='mb-0 flex min-w-0 items-center'>
                <span className='sr-only'>Search listings</span>
                <input autoFocus className='h-full w-full min-w-0 border-0 bg-transparent px-3 text-sm text-[#18201f] outline-none' name='q' type='search' defaultValue={searchParams.get('q') ?? ''} placeholder='Search for items' />
              </label>
              <label className='relative mb-0 flex min-w-0 items-center border-l border-[#d6ddd4]'>
                <span className='sr-only'>Category</span>
                <select className='h-full w-full min-w-0 appearance-none border-0 bg-transparent py-0 pl-1.5 pr-5 text-xs font-normal text-[#354139] outline-none sm:pl-3 sm:pr-8 sm:text-sm' name='category' defaultValue={searchParams.get('category') ?? ''}><option value=''>All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select>
                <ChevronDown className='pointer-events-none absolute right-1 size-4 text-[#354139] sm:right-3' aria-hidden='true' />
              </label>
            </div>
            <button type='button' className='mt-2 inline-flex min-h-11 items-center text-sm font-medium text-[#5f6962] underline underline-offset-4 hover:text-[#18201f]' aria-expanded={filtersOpen} aria-controls='advanced-search-filters' onClick={() => setFiltersOpen(!filtersOpen)}>
              Advanced filters
            </button>
      <div id='advanced-search-filters' className='mt-5' hidden={!filtersOpen}>
        <div className='grid grid-cols-2 gap-3'>
          <label className={labelClass}>Condition<select className={controlClass} name='condition' defaultValue={searchParams.get('condition') ?? ''}><option value=''>Any condition</option><option>Like New</option><option>Good</option><option>Acceptable</option><option>Used</option></select></label>
          <label className={labelClass}>Type<select className={controlClass} name='type' defaultValue={searchParams.get('type') ?? ''}><option value=''>All types</option><option>Sell</option><option>Swap</option><option value='Give'>Free</option></select></label>
          <label className={labelClass}>Subcategory<input className={controlClass} name='subcategory' defaultValue={searchParams.get('subcategory') ?? ''} /></label>
          <label className={labelClass}>Minimum price<input className={controlClass} name='minPrice' type='number' min='0' step='any' defaultValue={searchParams.get('minPrice') ?? ''} /></label>
          <label className={labelClass}>Maximum price<input className={controlClass} name='maxPrice' type='number' min='0' step='any' defaultValue={searchParams.get('maxPrice') ?? ''} /></label>
          <label className={labelClass}>Location<input className={controlClass} name='location' defaultValue={searchParams.get('location') ?? ''} /></label>
          <label className={labelClass}>Sort by<select className={controlClass} name='sort' defaultValue={searchParams.get('sort') ?? ''}><option value=''>Newest</option><option>Relevance</option><option>Price low to high</option><option>Price high to low</option></select></label>
        </div>
        <div className='mt-4 flex flex-wrap items-end gap-3 border-t border-[#e4e9e2] pt-4'>
          <button type='button' className='inline-flex min-h-11 items-center gap-2 rounded-md border border-[#cbd4c8] px-3 text-sm font-semibold hover:bg-[#f1f4ef]' onClick={() => near ? setNear(null) : findNearby()}><MapPin className='size-4' aria-hidden='true' />{near ? 'Remove nearby' : 'Use my location'}</button>
          {near ? <label className={labelClass}>Distance<select className={controlClass} name='radius' defaultValue={searchParams.get('radius') ?? '25'}><option value='10'>10 km</option><option value='25'>25 km</option><option value='50'>50 km</option><option value='100'>100 km</option></select></label> : null}
          <input type='hidden' name='lat' value={near?.latitude ?? ''} />
          <input type='hidden' name='lng' value={near?.longitude ?? ''} />
        </div>
        {locationError ? <p role='status' className='mt-2 text-sm text-[#a12a2a]'>{locationError}</p> : null}
      </div>
            <button type='submit' className='mt-5 min-h-11 w-full rounded-md bg-[#c8ec55] px-4 text-sm font-bold text-[#18201f] hover:bg-[#b7dc44]'>Show results</button>
          </form>
        </aside>
      </div>, document.body,
    ) : null}
    </>
  );
}
