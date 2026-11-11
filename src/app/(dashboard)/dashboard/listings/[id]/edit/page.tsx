import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { ListingFormClient } from '@/components/dashboard/ListingFormClient'
import {
  getCurrentActor,
  getSellerListing,
  listSelectableCategories,
  NotFoundError,
} from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function EditListingPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') redirect('/auth/login')
  if (actor.kind !== 'admin' && actor.accountStatus !== 'VERIFIED') {
    redirect('/dashboard/verification')
  }

  const { id } = await params
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) notFound()

  let listing
  try {
    listing = await getSellerListing(actor, numericId)
  } catch (err) {
    if (err instanceof NotFoundError) notFound()
    throw err
  }

  if (
    listing.status !== 'DRAFT' &&
    listing.status !== 'REJECTED' &&
    listing.status !== 'APPROVED'
  ) {
    redirect(`/dashboard/listings/${listing.id}`)
  }

  const categories = await listSelectableCategories(actor)

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/dashboard/listings/${listing.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Listing Details
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          {listing.status === 'APPROVED' ? 'Edit Approved Listing' : 'Edit Listing'}
        </h1>
      </div>

      <ListingFormClient categories={categories} initialListing={listing} />
    </div>
  )
}
