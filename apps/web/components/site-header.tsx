import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  Heart,
  House,
  Menu,
  MessageCircle,
  Plus,
  ShoppingBag,
  UserRound,
  X,
} from 'lucide-react';
import { signOutAction } from '../src/lib/supabase/actions';
import { createSupabaseServerClient } from '../src/lib/supabase/server';
import {
  getActiveCategories,
  isDatabaseModerator,
} from '../src/server/database';
import HeaderSearchPanel from './header-search-panel';
import PreloginHeaderLinks from './prelogin-header-links';

export default async function SiteHeader() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const moderator = user ? await isDatabaseModerator(user.id) : false;
  const categories = await getActiveCategories();

  return (
    <>
      <header className='sticky top-0 z-50 border-b border-[#e5e7e2] bg-white/95 text-[#1d211e] backdrop-blur-xl'>
        <div className='mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-3 py-2 sm:gap-4 sm:px-6 lg:px-8'>
          <Link
            href='/'
            className='flex shrink-0 items-center gap-2.5'
            aria-label='Zhelf home'
          >
            <span className='flex size-9 items-center justify-center rounded-[4px] bg-[#1d211e] text-[#c8ec55]'>
              <ArrowUpRight
                className='size-6 stroke-[2.5]'
                aria-hidden='true'
              />
            </span>
            <span className='text-2xl font-extrabold text-[#1d211e]'>
              Zhelf<span className='text-[#708f1f]'>.</span>
            </span>
          </Link>

          <div className='ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1'>
            <HeaderSearchPanel categories={categories} />
            {user ? (
              <>
                <Link
                  href='/profile'
                  className='hidden size-10 items-center justify-center rounded-lg text-slate-800 transition-colors hover:bg-white sm:flex'
                  aria-label='Profile'
                  title='Profile'
                >
                  <UserRound
                    className='size-5'
                    aria-hidden='true'
                  />
                </Link>
                <Link
                  href='/profile#saved-listings'
                  className='hidden size-10 items-center justify-center rounded-lg text-slate-800 transition-colors hover:bg-white sm:flex'
                  aria-label='Saved listings'
                  title='Saved listings'
                >
                  <Heart
                    className='size-5'
                    aria-hidden='true'
                  />
                </Link>
                <Link
                  href='/notifications'
                  className='flex size-8 items-center justify-center rounded-lg text-slate-800 transition-colors hover:bg-white sm:size-10'
                  aria-label='Notifications'
                  title='Notifications'
                >
                  <Bell
                    className='size-5'
                    aria-hidden='true'
                  />
                </Link>
                <Link
                  href='/offers'
                  className='flex size-8 items-center justify-center rounded-lg text-slate-800 transition-colors hover:bg-white sm:size-10'
                  aria-label='Shopping bag: offers'
                  title='Shopping bag: offers'
                >
                  <ShoppingBag
                    className='size-5'
                    aria-hidden='true'
                  />
                </Link>
              </>
            ) : (
              <PreloginHeaderLinks />
            )}
            <Link
              href='/sell'
              className='hidden items-center gap-2 rounded-md bg-[#c8ec55] px-4 py-2.5 text-sm font-semibold text-[#18201f] transition-colors hover:bg-[#b7dc44] sm:inline-flex'
            >
              <ArrowUpRight
                className='size-4'
                aria-hidden='true'
              />
              {user ? 'Sell now' : 'Share an item'}
            </Link>
          </div>

          <details className='group relative sm:hidden'>
            <summary
              className='flex size-8 cursor-pointer list-none items-center justify-center rounded-lg text-slate-800 transition-colors hover:bg-white [&::-webkit-details-marker]:hidden sm:size-10'
              aria-label='Toggle navigation menu'
            >
              <Menu
                className='size-6 group-open:hidden'
                aria-hidden='true'
              />
              <X
                className='hidden size-6 group-open:block'
                aria-hidden='true'
              />
            </summary>
            <div className='absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-[#dde3dc] bg-[#f8f6f5] p-4 text-slate-900 shadow-xl sm:w-96'>
              <nav
                className='flex flex-col'
                aria-label='Marketplace navigation'
              >
                {user ? (
                  <>
                    {moderator ? (
                      <Link
                        href='/admin'
                        className='rounded-lg px-3 py-2.5 text-sm text-slate-600 hover:bg-white hover:text-slate-900'
                      >
                        Administration
                      </Link>
                    ) : null}
                  </>
                ) : (
                  <PreloginHeaderLinks compact />
                )}
                <Link
                  href='/sell'
                  className='mt-2 flex items-center justify-center gap-2 rounded-lg bg-[#c8ec55] px-4 py-3 text-sm font-semibold text-[#18201f] hover:bg-[#b7dc44]'
                >
                  <ArrowUpRight
                    className='size-4'
                    aria-hidden='true'
                  />
                  Sell now
                </Link>
              </nav>
            </div>
          </details>
        </div>

        <nav
          className='mx-auto hidden max-w-7xl flex-wrap items-center gap-x-7 gap-y-2 border-t border-[#eceee9] px-4 py-3 text-sm font-medium text-[#555d56] sm:flex sm:px-6 lg:px-8'
          aria-label='Listing categories'
        >
          <Link
            href='/#listings'
            className='font-semibold text-[#1d211e] hover:text-[#58741f]'
          >
            Discover
          </Link>
          {moderator ? <Link href='/admin'>Administration</Link> : null}
          {categories.slice(0, 6).map((name) => (
            <Link
              key={name}
              href={`/?category=${encodeURIComponent(name)}#listings`}
              className='whitespace-nowrap transition-colors hover:text-[#58741f]'
            >
              {name}
            </Link>
          ))}
        </nav>
      </header>
      <nav
        className='mobile-navigation sm:hidden'
        aria-label='Main navigation'
      >
        <Link
          href='/#listings'
          aria-label='Discover'
          title='Discover'
        >
          <House aria-hidden='true' />
          <span>Discover</span>
        </Link>
        <Link
          href='/profile#saved-listings'
          aria-label='Saved listings'
          title='Saved listings'
        >
          <Heart aria-hidden='true' />
          <span>Saved</span>
        </Link>
        <Link
          href='/sell'
          className='mobile-navigation-add'
          aria-label='List an item'
          title='List an item'
        >
          <Plus aria-hidden='true' />
          <span>Sell</span>
        </Link>
        <Link
          href='/messages'
          aria-label='Messages'
          title='Messages'
        >
          <MessageCircle aria-hidden='true' />
          <span>Messages</span>
        </Link>
        <Link
          href='/profile'
          aria-label='Profile'
          title='Profile'
        >
          <UserRound aria-hidden='true' />
          <span>Profile</span>
        </Link>
      </nav>
    </>
  );
}
