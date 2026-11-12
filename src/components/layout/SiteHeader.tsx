import Link from 'next/link'
import { Search, ShieldCheck } from 'lucide-react'
import { AccountMenu, type HeaderActorSummary } from './AccountMenu'

export function SiteHeader({ actor }: { actor: HeaderActorSummary | null }) {
  const isDev = process.env.NODE_ENV === 'development'

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2.5 text-slate-900 no-underline"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0f4c81] text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight">SecureMarket</span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Identity-Verified Classifieds
            </span>
          </span>
        </Link>

        <form
          action="/browse"
          method="GET"
          role="search"
          aria-label="Search marketplace listings"
          className="hidden max-w-xs flex-1 md:block"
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
              placeholder="Search verified listings..."
              className="block h-9 w-full rounded-lg border border-slate-300 bg-slate-50 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f4c81] focus:bg-white focus:outline-none"
            />
          </div>
        </form>

        <nav aria-label="Primary" className="flex items-center gap-1.5 sm:gap-2">
          <Link
            href="/browse"
            className="rounded-lg px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          >
            Browse
          </Link>

          {actor && actor.accountStatus !== 'SUSPENDED' ? (
            <Link
              href="/dashboard"
              className="hidden rounded-lg px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
            >
              Dashboard
            </Link>
          ) : null}

          {actor && actor.role === 'ADMIN' ? (
            <Link
              href="/admin"
              className="hidden rounded-lg px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
            >
              Admin
            </Link>
          ) : null}

          {isDev ? (
            <>
              <Link
                href="/dev/outbox"
                className="hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 lg:inline-flex"
              >
                Outbox
              </Link>
              <Link
                href="/dev/ui"
                className="hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 lg:inline-flex"
              >
                UI Kit
              </Link>
            </>
          ) : null}

          {actor ? (
            <AccountMenu actor={actor} />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/auth/login"
                className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50"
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
