import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft, FileText } from 'lucide-react'
import { MyListingsActions } from '@/components/dashboard/MyListingsActions'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, StatusBadge } from '@/components/ui'
import { getCurrentActor, getSellerListing, NotFoundError } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function SellerListingDetailPage({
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/dashboard/listings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to My Listings
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">{listing.title}</h1>
            <StatusBadge status={listing.status} />
            {listing.status === 'APPROVED' ? <StatusBadge status={listing.availability} /> : null}
          </div>
        </div>

        <MyListingsActions
          listingId={listing.id}
          status={listing.status}
          availability={listing.availability}
        />
      </div>

      {listing.rejectionReason ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">Rejection Reason</p>
          <p className="mt-1">{listing.rejectionReason}</p>
        </div>
      ) : null}

      {listing.infoRequestMessage ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Information Requested</p>
          <p className="mt-1">{listing.infoRequestMessage}</p>
        </div>
      ) : null}

      {listing.activeRevision ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
          <div className="flex items-center gap-2">
            <p className="font-semibold">Open Revision (#{listing.activeRevision.id})</p>
            <Badge variant="info">{listing.activeRevision.status}</Badge>
          </div>
          <p className="mt-1 text-xs">
            Your live listing stays visible while changes are reviewed.
          </p>
          {listing.activeRevision.status === 'PENDING' && listing.activeRevision.reason ? (
            <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
              Administrator requested info: {listing.activeRevision.reason}
            </p>
          ) : null}
        </div>
      ) : null}

      {listing.latestRejectedRevision ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">Latest Revision Rejected</p>
          <p className="mt-1">{listing.latestRejectedRevision.reason ?? 'No reason provided.'}</p>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Listing Summary</CardTitle>
          <CardDescription>
            {listing.categoryName ?? 'Uncategorized'} ·{' '}
            {listing.price !== null ? `PKR ${listing.price.toLocaleString()}` : 'Price unset'} ·{' '}
            {listing.condition ?? 'Condition unset'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <p className="text-xs font-semibold text-slate-500">Description</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-800">
              {listing.description || 'No description yet.'}
            </p>
          </div>

          {listing.photos.length > 0 ? (
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-500">
                Photographs ({listing.photos.length})
              </p>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {listing.photos.map((photo, idx) => (
                  <div key={photo.id} className="overflow-hidden rounded-lg border border-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/files/${photo.id}`}
                      alt={`${listing.title} photo ${idx + 1}`}
                      className="h-32 w-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-t border-slate-100 pt-4">
            <p className="mb-2 text-xs font-semibold text-slate-500">
              Private Ownership Evidence ({listing.evidenceFiles.length})
            </p>
            {listing.serialNumber ? (
              <p className="mb-2 text-xs text-slate-700">Serial: {listing.serialNumber}</p>
            ) : null}
            {listing.ownershipNotes ? (
              <p className="mb-2 whitespace-pre-wrap text-xs text-slate-700">
                Notes: {listing.ownershipNotes}
              </p>
            ) : null}
            {listing.evidenceFiles.length === 0 ? (
              <p className="text-xs text-slate-500">No evidence documents attached yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {listing.evidenceFiles.map((ev) => (
                  <li key={ev.id} className="flex items-center gap-2 text-xs">
                    <FileText className="h-3.5 w-3.5 text-[#0f4c81]" aria-hidden="true" />
                    <a
                      href={`/api/files/${ev.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-[#0f4c81] hover:underline"
                    >
                      {ev.originalName}
                    </a>
                    <span className="text-slate-500">({ev.kind})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
