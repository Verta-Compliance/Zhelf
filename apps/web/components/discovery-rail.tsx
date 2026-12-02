import Link from 'next/link';
import { ArrowRight, Package } from 'lucide-react';
import type { Listing } from '@zhelf/shared';

export default function DiscoveryRail({
  title,
  listings,
  href,
}: {
  title: string;
  listings: Listing[];
  href: string;
}) {
  if (!listings.length) return null;
  return (
    <section className='border-t border-[#39433b] py-6'>
      <div className='mb-4 flex items-center justify-between gap-4'>
        <h2 className='text-lg font-semibold text-white'>{title}</h2>
        <Link
          href={href}
          className='inline-flex items-center gap-1 text-sm font-semibold text-[#c8ec55]'
        >
          Browse{' '}
          <ArrowRight
            className='size-4'
            aria-hidden='true'
          />
        </Link>
      </div>
      <div className='grid grid-flow-col auto-cols-[minmax(150px,1fr)] gap-3 overflow-x-auto sm:auto-cols-[minmax(180px,1fr)] lg:auto-cols-[minmax(180px,1fr)]'>
        {listings.slice(0, 4).map((listing) => (
          <Link
            key={listing.id}
            href={`/listings/${listing.id}`}
            className='min-w-0 overflow-hidden rounded-md border border-[#39433b] bg-[#1a211c]'
          >
            {listing.images[0] ? (
              <img
                src={listing.images[0]}
                alt=''
                className='aspect-4/3 w-full object-cover'
              />
            ) : (
              <span className='grid aspect-4/3 place-items-center bg-[#28332a] text-[#c0c9bd]'>
                <Package aria-hidden='true' />
              </span>
            )}
            <span className='block truncate px-3 pt-3 text-sm font-semibold text-white'>
              {listing.title}
            </span>
            <span className='block px-3 pb-3 pt-1 text-xs text-[#c1ccc1]'>
              {listing.tradeMode === 'Give'
                ? 'Free'
                : listing.tradeMode === 'Swap'
                  ? 'Swap'
                  : `$${listing.price}`}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
