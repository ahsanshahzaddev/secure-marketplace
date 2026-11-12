import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import type { Metadata } from 'next'
import { BrowseCatalogClient } from '@/components/marketplace/BrowseCatalogClient'
import { publicListingQuerySchema } from '@/lib/validation/public'
import { listPublicListings } from '@/server/services'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Browse Verified Listings | SecureMarket',
  description:
    'Search and filter approved listings from identity-verified sellers across SecureMarket.',
}

function normalizeSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(raw)) {
    out[key] = Array.isArray(value) ? value[0] : value
  }
  return out
}

export default async function BrowseMarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const raw = normalizeSearchParams(await searchParams)
  const parsed = publicListingQuerySchema.safeParse(raw)

  if (!parsed.success) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Browse Marketplace</h1>
          <p className="mt-1 text-sm text-slate-600">
            Approved listings from identity-verified sellers.
          </p>
        </div>

        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-2">
              <h2 className="font-semibold text-red-950">Invalid search or filter parameters</h2>
              <p>{parsed.error.issues[0]?.message ?? 'One or more filter values are invalid.'}</p>
              <Link
                href="/browse"
                className="inline-flex h-9 items-center rounded-lg bg-red-800 px-3.5 text-xs font-medium text-white hover:bg-red-900"
              >
                Reset filters and browse all
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const data = await listPublicListings(parsed.data)

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Browse Marketplace</h1>
        <p className="mt-1 text-sm text-slate-600">
          Every seller verified via CNIC & selfie review; every listing backed by ownership checks.
        </p>
      </div>

      <BrowseCatalogClient basePath="/browse" data={data} activeFilters={parsed.data} />
    </div>
  )
}
