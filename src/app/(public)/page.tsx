import Link from 'next/link'
import { ArrowRight, CheckCircle2, Search, ShieldCheck, Tag } from 'lucide-react'
import { ProductCard } from '@/components/marketplace/ProductCard'
import { Card, EmptyState } from '@/components/ui'
import { getHomepageData } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function MarketplaceHomePage() {
  const data = await getHomepageData()

  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-6 sm:py-10">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10">
        <div className="max-w-3xl space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Two-Gate Trust Architecture
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Every seller identity-verified. Every listing reviewed.
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
            SecureMarket verifies seller identity via CNIC and selfie checks before account
            activation, and admins review every listing alongside ownership proof before it appears
            here. Browse freely with no login required.
          </p>

          <form
            action="/browse"
            method="GET"
            role="search"
            aria-label="Search approved marketplace listings"
            className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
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
                placeholder="Search laptops, smartphones, cameras, monitors..."
                className="block h-11 w-full rounded-lg border border-slate-300 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f4c81] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-lg bg-[#0f4c81] px-5 text-sm font-medium text-white hover:bg-[#0c3d68]"
            >
              Search listings
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              {data.stats.verifiedActiveListings} live verified{' '}
              {data.stats.verifiedActiveListings === 1 ? 'listing' : 'listings'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              {data.stats.activeCategories} active{' '}
              {data.stats.activeCategories === 1 ? 'category' : 'categories'}
            </span>
            <Link
              href="/browse"
              className="inline-flex items-center gap-1 font-semibold text-[#0f4c81] hover:underline"
            >
              Explore all listings
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="categories-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="categories-heading" className="text-xl font-bold text-slate-900">
              Browse by category
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Categories appear once at least one reviewed listing is available.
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

      <section aria-labelledby="recent-listings-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="recent-listings-heading" className="text-xl font-bold text-slate-900">
              Recently added
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Latest approved items from identity-verified sellers.
            </p>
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

      <section aria-labelledby="trust-guide-heading" className="grid gap-4 md:grid-cols-3">
        <h2 id="trust-guide-heading" className="sr-only">
          How SecureMarket verification works
        </h2>
        <Card className="space-y-2 p-5">
          <h3 className="text-sm font-semibold text-slate-900">1. Identity-verified sellers</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Sellers verify their email, phone, CNIC front & back, and a live selfie capture reviewed
            by human administrators before listing privileges are unlocked.
          </p>
        </Card>
        <Card className="space-y-2 p-5">
          <h3 className="text-sm font-semibold text-slate-900">2. Ownership-backed listings</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Every product submission and material edit is checked with private invoices, warranty
            cards, or ownership photos before going public.
          </p>
        </Card>
        <Card className="space-y-2 p-5">
          <h3 className="text-sm font-semibold text-slate-900">3. Safe in-person diligence</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Verification confirms seller identity and submitted documentation—it does not replace
            inspecting physical condition in person before exchanging payment.
          </p>
        </Card>
      </section>
    </div>
  )
}
