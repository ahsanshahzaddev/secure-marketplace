import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Calendar, ChevronRight, ShieldCheck, Tag } from 'lucide-react'
import type { Metadata } from 'next'
import { AiShoppingAssistant } from '@/components/marketplace/AiShoppingAssistant'
import { ListingActions } from '@/components/marketplace/ListingActions'
import { ListingGallery } from '@/components/marketplace/ListingGallery'
import { ProductCard } from '@/components/marketplace/ProductCard'
import { Avatar, Badge, Card } from '@/components/ui'
import {
  formatConditionLabel,
  formatMonthYear,
  formatPkr,
  formatShortDate,
} from '@/lib/format'
import { getCurrentActor, getPublicListingDetail } from '@/server/services'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const detail = await getPublicListingDetail(id).catch(() => null)
  if (!detail) {
    return {
      title: 'Listing Not Found | SLX',
      description: 'This listing is unavailable or no longer active on SLX.',
    }
  }

  const descriptionText = detail.listing.description.replace(/\s+/g, ' ').trim().slice(0, 155)
  return {
    title: `${detail.listing.title} (${formatPkr(detail.listing.pricePkr)}) | SLX`,
    description:
      descriptionText ||
      `Verified listing by ${detail.listing.seller.displayName} on SLX.`,
  }
}

export default async function PublicListingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const [detail, actor] = await Promise.all([
    getPublicListingDetail(id).catch(() => null),
    getCurrentActor(),
  ])

  if (!detail) {
    notFound()
  }

  const { listing, relatedListings } = detail

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
        <Link href="/" className="hover:text-slate-900 hover:underline">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <Link href="/browse" className="hover:text-slate-900 hover:underline">
          Browse
        </Link>
        {listing.category ? (
          <>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <Link
              href={`/category/${listing.category.slug}`}
              className="hover:text-slate-900 hover:underline"
            >
              {listing.category.name}
            </Link>
          </>
        ) : null}
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span className="truncate font-medium text-slate-900">{listing.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <ListingGallery title={listing.title} photoFileIds={listing.photoFileIds} />
        </div>

        <div className="space-y-6">
          <div className="space-y-3 border-b border-slate-200 pb-5">
            <div className="flex flex-wrap items-center gap-2">
              {listing.category ? (
                <Link
                  href={`/category/${listing.category.slug}`}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-[#0f4c81] hover:border-[#0f4c81]/40"
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {listing.category.name}
                </Link>
              ) : null}
              <Badge variant="neutral">{formatConditionLabel(listing.condition)}</Badge>
              <Badge variant="success">Admin Reviewed</Badge>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {listing.title}
            </h1>

            <p className="text-2xl font-bold text-[#0f4c81]">{formatPkr(listing.pricePkr)}</p>

            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Posted {formatShortDate(listing.createdAt)}
            </p>
          </div>

          <section aria-labelledby="listing-description-heading" className="space-y-2">
            <h2 id="listing-description-heading" className="text-sm font-semibold text-slate-900">
              Description
            </h2>
            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-slate-700">
              {listing.description}
            </p>
          </section>

          <Card className="space-y-4 p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar
                  name={listing.seller.displayName}
                  src={
                    listing.seller.avatarFileId
                      ? `/api/files/${listing.seller.avatarFileId}?variant=thumb`
                      : null
                  }
                  size="lg"
                  verified
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/u/${listing.seller.id}`}
                      className="text-base font-semibold text-slate-900 hover:text-[#0f4c81] hover:underline"
                    >
                      {listing.seller.displayName}
                    </Link>
                    <Badge variant="success">
                      <ShieldCheck className="mr-1 inline h-3 w-3" aria-hidden="true" />
                      Identity Verified
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Member since {formatMonthYear(listing.seller.memberSince)} ·{' '}
                    {listing.seller.activeListingCount} active{' '}
                    {listing.seller.activeListingCount === 1 ? 'listing' : 'listings'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-600">
                CNIC, selfie, and item ownership documentation reviewed by moderators.
              </p>
              <Link
                href={`/u/${listing.seller.id}`}
                className="text-xs font-semibold text-[#0f4c81] hover:underline"
              >
                View seller profile
              </Link>
            </div>
          </Card>

          <ListingActions
            listingId={listing.id}
            listingSlugId={listing.slugId}
            sellerId={listing.seller.id}
            viewer={{
              kind: actor.kind,
              userId: actor.kind === 'anonymous' ? null : actor.userId,
              accountStatus: actor.kind === 'anonymous' ? null : actor.accountStatus,
            }}
          />

          <AiShoppingAssistant listingId={listing.id} listingTitle={listing.title} />
        </div>
      </div>

      {relatedListings.length > 0 ? (
        <section
          aria-labelledby="related-listings-heading"
          className="space-y-4 border-t border-slate-200 pt-8"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="related-listings-heading" className="text-xl font-bold text-slate-900">
              Related listings
            </h2>
            {listing.category ? (
              <Link
                href={`/category/${listing.category.slug}`}
                className="text-sm font-medium text-[#0f4c81] hover:underline"
              >
                More in {listing.category.name}
              </Link>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {relatedListings.map((item) => (
              <ProductCard key={item.id} listing={item} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
