import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, CheckCircle2, Search, ShieldCheck, Tag } from 'lucide-react'
import { ProductCard } from '@/components/marketplace/ProductCard'
import { Card, EmptyState } from '@/components/ui'
import { getHomepageData } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function MarketplaceHomePage() {
  const data = await getHomepageData()

  return (
    <div className="mx-auto max-w-7xl space-y-16 px-4 py-8 sm:px-6 sm:py-12">
      <section className="motion-fade relative overflow-hidden rounded-[2rem] bg-[#eef0ff] shadow-sm dark:bg-slate-900">
        <div className="grid min-h-[34rem] items-end lg:grid-cols-[0.85fr_1.15fr]">
          <div className="relative z-10 p-7 sm:p-10 lg:p-14">
            <p className="mb-5 text-xs font-bold uppercase tracking-[0.2em] text-indigo-700 dark:text-indigo-300">
              Buy · Sell · Trade
            </p>
            <h1 className="max-w-xl text-4xl font-black tracking-[-0.055em] text-slate-950 sm:text-6xl dark:text-white">
              Good finds start here.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-slate-600 sm:text-lg dark:text-slate-300">
              Find the things you need, pass on the things you do not, and make your next local deal
              feel simple.
            </p>

            <form
              action="/browse"
              method="GET"
              role="search"
              aria-label="Search approved marketplace listings"
              className="mt-8 flex max-w-2xl flex-col gap-2 sm:flex-row"
            >
              <label htmlFor="hero-search-input" className="sr-only">
                Search listings by product title
              </label>
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="hero-search-input"
                  name="q"
                  type="search"
                  maxLength={120}
                  placeholder="Search phones, furniture, fashion..."
                  className="block h-12 w-full rounded-xl border border-slate-300 bg-slate-50 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 px-6 text-sm font-bold text-white hover:bg-blue-700"
              >
                Search
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />{' '}
                {data.stats.verifiedActiveListings} active listings
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />{' '}
                {data.stats.activeCategories} categories
              </span>
              <Link
                href="/browse"
                className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline dark:text-blue-300"
              >
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div className="relative min-h-[22rem] self-stretch overflow-hidden lg:min-h-full">
            <Image
              src="/hero.png"
              alt="SLX marketplace on a phone with popular products"
              fill
              priority
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#eef0ff] via-transparent to-transparent lg:w-2/5" />
          </div>
        </div>
      </section>

      <section aria-labelledby="categories-heading" className="motion-rise space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="categories-heading" className="text-xl font-bold text-slate-900">
              Browse by category
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Explore what people are listing right now.
            </p>
          </div>
          <Link href="/browse" className="text-sm font-medium text-[#0f4c81] hover:underline">
            View catalog
          </Link>
        </div>

        {data.categories.length === 0 ? (
          <EmptyState
            icon={<Tag className="h-5 w-5" aria-hidden="true" />}
            title="No active categories yet"
            description="Categories populate automatically as verified sellers submit listings that pass admin review."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {data.categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/category/${cat.slug}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3.5 transition hover:border-[#0f4c81]/50 hover:shadow-xs"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{cat.name}</p>
                  <p className="text-xs text-slate-500">
                    {cat.listingCount} {cat.listingCount === 1 ? 'listing' : 'listings'}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </section>

      <section
        aria-labelledby="recent-listings-heading"
        className="motion-rise space-y-4 [animation-delay:120ms]"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="recent-listings-heading" className="text-xl font-bold text-slate-900">
              Recently added
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">Fresh listings worth a look.</p>
          </div>
          <Link href="/browse" className="text-sm font-medium text-[#0f4c81] hover:underline">
            Browse all
          </Link>
        </div>

        {data.recentListings.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
            title="No approved listings live yet"
            description="Check back soon or sign in to submit a verified listing."
            action={
              <Link
                href="/auth/login"
                className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
              >
                Sign in to sell
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data.recentListings.map((listing) => (
              <ProductCard key={listing.id} listing={listing} />
            ))}
          </div>
        )}
      </section>

      <section
        aria-labelledby="trust-guide-heading"
        className="motion-rise grid gap-4 [animation-delay:220ms] md:grid-cols-3"
      >
        <h2 id="trust-guide-heading" className="sr-only">
          How SLX keeps the marketplace useful
        </h2>
        <Card className="space-y-2 p-5">
          <h3 className="text-sm font-semibold text-slate-900">1. Clear listings</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            See the important details up front, including photos, condition, price, and location.
          </p>
        </Card>
        <Card className="space-y-2 p-5">
          <h3 className="text-sm font-semibold text-slate-900">2. Real conversations</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Message sellers directly through the platform and ask the questions that matter before
            you meet.
          </p>
        </Card>
        <Card className="space-y-2 p-5">
          <h3 className="text-sm font-semibold text-slate-900">3. Your call</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Compare options, arrange a viewing, and decide what works for you before exchanging
            anything.
          </p>
        </Card>
      </section>
    </div>
  )
}
