import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, AlertTriangle } from 'lucide-react'
import { AiVerificationAuditCard } from '@/components/admin/AiVerificationAuditCard'
import {
  ListingPhotosGallery,
  OwnershipEvidenceGroupedViewer,
} from '@/components/admin/ListingMediaReviewSections'
import { ProductModerationClient } from '@/components/admin/ProductModerationClient'
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui'
import { getAdminProductDetail, NotFoundError, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const admin = await requireAdmin()
  const { id } = await params
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    notFound()
  }

  let listing
  try {
    listing = await getAdminProductDetail(admin, numericId)
  } catch (error) {
    if (error instanceof NotFoundError) notFound()
    throw error
  }

  const sellerSuspended = listing.seller.accountStatus === 'SUSPENDED'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Product Management
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">Product #{listing.id}</h1>
            <StatusBadge status={listing.status} />
            <StatusBadge status={listing.availability} />
          </div>
          <p className="text-xs text-slate-500">
            Created {new Date(listing.createdAt).toLocaleString()}
            {listing.approvedAt ? ` · Approved ${new Date(listing.approvedAt).toLocaleString()}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(listing.status === 'PENDING' || listing.status === 'UNDER_REVIEW') ? (
            <Link
              href={`/admin/products/review/listing/${listing.id}`}
              className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-3 text-xs font-medium text-white hover:bg-[#0c3d68]"
            >
              Open in Review Queue
            </Link>
          ) : null}
          {listing.activeRevisionId ? (
            <Link
              href={`/admin/products/review/revision/${listing.activeRevisionId}`}
              className="inline-flex h-9 items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-950 hover:bg-amber-100"
            >
              Inspect Open Revision #{listing.activeRevisionId}
            </Link>
          ) : null}
        </div>
      </div>

      {listing.status === 'APPROVED' && sellerSuspended ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">Hidden due to Seller Suspension</p>
            <p className="mt-0.5 text-xs">
              This listing remains APPROVED in storage, but public marketplace queries and anonymous
              photo requests automatically block it while seller {listing.seller.displayName} is
              SUSPENDED.
            </p>
          </div>
        </div>
      ) : null}

      <AiVerificationAuditCard
        audit={listing.aiVerification}
        currentStatus={listing.status}
        canOverride={listing.canOverrideAiDecision}
        overrideEndpoint={`/api/admin/products/review/listing/${listing.id}`}
        includeExpectedStatus
      />

      <ProductModerationClient
        listingId={listing.id}
        title={listing.title}
        status={listing.status}
        canRestore={listing.canRestore}
        restoreBlockedReason={listing.restoreBlockedReason}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{listing.title}</CardTitle>
            <CardDescription>Listing details and compliance metadata.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500">Price</dt>
                <dd className="font-semibold text-slate-900">
                  {listing.price !== null ? `PKR ${listing.price.toLocaleString()}` : 'Unset'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Condition</dt>
                <dd className="font-medium text-slate-900">{listing.condition ?? 'Unset'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Category</dt>
                <dd className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900">
                  <span>{listing.categoryName ?? 'Uncategorized'}</span>
                  {listing.categoryId ? (
                    <Badge variant={listing.categoryIsActive ? 'success' : 'neutral'}>
                      {listing.categoryIsActive ? 'Active' : 'Inactive'}
                    </Badge>
                  ) : null}
                </dd>
              </div>
            </dl>

            <div>
              <p className="text-xs font-medium text-slate-500">Description</p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-800">
                {listing.description || 'No description.'}
              </p>
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Serial Number</dt>
                <dd className="mt-0.5 font-mono text-xs text-slate-800">
                  {listing.serialNumber ?? 'None provided'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Ownership Notes</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-xs text-slate-800">
                  {listing.ownershipNotes ?? 'None provided'}
                </dd>
              </div>
            </dl>

            {listing.rejectionReason ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <p className="font-semibold">Recorded Removal / Rejection Reason</p>
                <p className="mt-1 whitespace-pre-wrap">{listing.rejectionReason}</p>
              </div>
            ) : null}

            {listing.infoRequestMessage ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-semibold">Latest Info Request Message</p>
                <p className="mt-1 whitespace-pre-wrap">{listing.infoRequestMessage}</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Seller Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="font-semibold text-slate-900">{listing.seller.displayName}</p>
              <p className="text-xs text-slate-500">{listing.seller.fullName}</p>
            </div>
            <div className="space-y-1 text-xs text-slate-700">
              <p>Email: {listing.seller.email}</p>
              <p>Phone: {listing.seller.phone}</p>
              <p>City: {listing.seller.city ?? 'Not set'}</p>
              <p>Approved listings: {listing.seller.approvedListingsCount}</p>
            </div>
            <div className="flex items-center justify-between pt-2">
              <StatusBadge status={listing.seller.accountStatus} />
              <Link
                href={`/admin/users/${listing.seller.id}`}
                className="text-xs font-medium text-[#0f4c81] hover:underline"
              >
                Manage user →
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Product Photos ({listing.photos.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <ListingPhotosGallery photos={listing.photos} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Private Ownership Evidence ({listing.evidenceFiles.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <OwnershipEvidenceGroupedViewer evidenceFiles={listing.evidenceFiles} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Decision History ({listing.decisions.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {listing.decisions.length === 0 ? (
              <p className="text-xs text-slate-500">No admin decisions recorded yet.</p>
            ) : (
              <ul className="space-y-3">
                {listing.decisions.map((decision, idx) => (
                  <li key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge status={decision.decision} />
                      <span className="text-slate-500">
                        {decision.decidedByLabel} · {new Date(decision.decidedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-slate-800">{decision.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Revision History ({listing.revisions.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {listing.revisions.length === 0 ? (
              <p className="text-xs text-slate-500">No material revisions submitted for this listing.</p>
            ) : (
              <ul className="space-y-3">
                {listing.revisions.map((rev) => (
                  <li key={rev.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">Revision #{rev.id}</span>
                        <StatusBadge status={rev.status} />
                      </div>
                      <Link
                        href={`/admin/products/review/revision/${rev.id}`}
                        className="font-medium text-[#0f4c81] hover:underline"
                      >
                        Inspect →
                      </Link>
                    </div>
                    <p className="mt-1 font-medium text-slate-800">{rev.title}</p>
                    {rev.reason ? (
                      <p className="mt-1 whitespace-pre-wrap text-slate-600">{rev.reason}</p>
                    ) : null}
                    <p className="mt-1 text-[11px] text-slate-500">
                      Created {new Date(rev.createdAt).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
