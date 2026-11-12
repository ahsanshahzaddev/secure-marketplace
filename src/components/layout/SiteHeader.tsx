import Link from 'next/link'
import Image from 'next/image'
import { Plus, Search } from 'lucide-react'
import { AccountMenu, type HeaderActorSummary } from './AccountMenu'
import { ThemeToggle } from './ThemeToggle'

export function SiteHeader({ actor }: { actor: HeaderActorSummary | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-950/90">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center text-slate-900 no-underline dark:text-white"
        >
          <Image
            src="/logo.jpeg"
            alt="SLX"
            width={817}
            height={474}
            priority
            className="h-11 w-[7.25rem] object-contain object-left"
          />
        </Link>

        <form
          action="/browse"
          method="GET"
          role="search"
          aria-label="Search marketplace listings"
          className="hidden max-w-sm flex-1 md:block"
        >
          <label htmlFor="header-search-input" className="sr-only">
            Search marketplace listings
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="header-search-input"
              name="q"
              type="search"
              maxLength={120}
              placeholder="Search listings..."
              className="block h-10 w-full rounded-xl border border-slate-200 bg-slate-50/80 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:bg-slate-900"
            />
          </div>
        </form>

        <nav aria-label="Primary" className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <Link
            href="/browse"
            className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Browse
          </Link>

          <Link
            href="/dashboard/listings/new"
            className="hidden items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-bold text-white shadow-sm shadow-blue-600/20 hover:bg-blue-700 sm:inline-flex"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Sell an item
          </Link>

          {actor && actor.accountStatus !== 'SUSPENDED' ? (
            <Link
              href="/dashboard"
              className="hidden rounded-lg px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white sm:inline-flex"
            >
              Dashboard
            </Link>
          ) : null}

          {actor && actor.role === 'ADMIN' ? (
            <Link
              href="/admin"
              className="hidden rounded-lg px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white sm:inline-flex"
            >
              Admin
            </Link>
          ) : null}

          {actor ? (
            <AccountMenu actor={actor} />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/auth/login"
                className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                Sign in
              </Link>
              <Link
                href="/auth/register"
                className="hidden h-9 items-center rounded-lg bg-[#0f4c81] px-3.5 text-sm font-medium text-white hover:bg-[#0c3d68] sm:inline-flex"
              >
                Register
              </Link>
            </div>
          )}
        </nav>
      </div>
    </header>
  )
}
