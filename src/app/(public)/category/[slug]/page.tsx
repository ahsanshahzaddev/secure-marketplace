import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AlertCircle, ChevronRight } from 'lucide-react'
import type { Metadata } from 'next'
import { BrowseCatalogClient } from '@/components/marketplace/BrowseCatalogClient'
import { publicListingQuerySchema } from '@/lib/validation/public'
import { getActiveCategoryBySlug, listPublicListings } from '@/server/services'

export const dynamic = 'force-dynamic'

function normalizeSearchParams(
  raw: Record<string, string | string[] | undefined>,
): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(raw)) {
    out[key] = Array.isArray(value) ? value[0] : value
  }
  return out
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const category = await getActiveCategoryBySlug(slug).catch(() => null)
  if (!category) {
    return { title: 'Category Not Found | SecureMarket' }
  }
  return {
    title: `${category.name} — Verified Listings | SecureMarket`,
    description: `Browse identity-verified and admin-reviewed listings in ${category.name} on SecureMarket.`,
  }
}

export default async function CategoryBrowsePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const category = await getActiveCategoryBySlug(slug)
  if (!category) {
    notFound()
  }

  const raw = normalizeSearchParams(await searchParams)
  const parsed = publicListingQuerySchema.safeParse({
    ...raw,
    category: category.slug,
  })

  if (!parsed.success) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-2">
              <h1 className="text-lg font-semibold text-red-950">Invalid filter parameters</h1>
              <p>{parsed.error.issues[0]?.message ?? 'One or more filter values are invalid.'}</p>
              <Link
                href={`/category/${category.slug}`}
                className="inline-flex h-9 items-center rounded-lg bg-red-800 px-3.5 text-xs font-medium text-white hover:bg-red-900"
              >
                Reset category filters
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
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-600">
        <Link href="/" className="hover:text-slate-900 hover:underline">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <Link href="/browse" className="hover:text-slate-900 hover:underline">
          Browse
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span className="font-medium text-slate-900">{category.name}</span>
      </nav>

      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{category.name}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Approved {category.name.toLowerCase()} listings from identity-verified sellers.
        </p>
      </div>

      <BrowseCatalogClient
        basePath={`/category/${category.slug}`}
        lockedCategory={category}
        data={data}
        activeFilters={parsed.data}
      />
    </div>
  )
}
