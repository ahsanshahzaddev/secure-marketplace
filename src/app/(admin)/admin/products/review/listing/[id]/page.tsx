import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { AiVerificationAuditCard } from '@/components/admin/AiVerificationAuditCard'
import {
  ListingPhotosGallery,
  OwnershipEvidenceGroupedViewer,
} from '@/components/admin/ListingMediaReviewSections'
import { ProductReviewActionsClient } from '@/components/admin/ProductReviewActionsClient'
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

export default async function AdminListingReviewDetailPage({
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/admin/products/review"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Product Review Queue
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              Review New Listing #{listing.id}
            </h1>
            <Badge variant="info">New Listing</Badge>
            <StatusBadge status={listing.status} />
          </div>
          <p className="text-xs text-slate-500">
            Submitted {listing.submittedAt ? new Date(listing.submittedAt).toLocaleString() : 'N/A'}
          </p>
        </div>

        <Link
          href={`/admin/products/${listing.id}`}
          className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
        >
          Open Product Record
        </Link>
      </div>

      <AiVerificationAuditCard
        audit={listing.aiVerification}
        currentStatus={listing.status}
        canOverride={listing.canOverrideAiDecision}
        overrideEndpoint={`/api/admin/products/review/listing/${listing.id}`}
        includeExpectedStatus
      />

      <ProductReviewActionsClient
        kind="listing"
        targetId={listing.id}
        status={listing.status}
        targetLabel={listing.title}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{listing.title}</CardTitle>
            <CardDescription>
              Plain text submission details reviewed prior to marketplace visibility.
            </CardDescription>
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
                {listing.categoryCreator ? (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Created by {listing.categoryCreator.displayName} ({listing.categoryCreator.email})
                  </p>
                ) : null}
              </div>
            </dl>

            <div>
              <p className="text-xs font-medium text-slate-500">Description</p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-800">
                {listing.description || 'No description provided.'}
              </p>
            </div>

            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-500">Serial Number / Identifier</dt>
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Seller Summary</CardTitle>
            <CardDescription>Verified account context and trust record.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="font-semibold text-slate-900">{listing.seller.displayName}</p>
              <p className="text-xs text-slate-500">Legal name: {listing.seller.fullName}</p>
            </div>
            <div className="space-y-1 text-xs text-slate-700">
              <p>Email: {listing.seller.email}</p>
              <p>Phone: {listing.seller.phone}</p>
              <p>City: {listing.seller.city ?? 'Not recorded'}</p>
              <p>Joined: {new Date(listing.seller.createdAt).toLocaleDateString()}</p>
              <p>Approved listings: {listing.seller.approvedListingsCount}</p>
            </div>
            <div className="flex items-center justify-between pt-2">
              <StatusBadge status={listing.seller.accountStatus} />
              <Link
                href={`/admin/users/${listing.seller.id}`}
                className="text-xs font-medium text-[#0f4c81] hover:underline"
              >
                Inspect seller →
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Product Photo Gallery ({listing.photos.length})</CardTitle>
          <CardDescription>Served via private authorization endpoint /api/files/[id].</CardDescription>
        </CardHeader>
        <CardContent>
          <ListingPhotosGallery photos={listing.photos} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Private Ownership Evidence ({listing.evidenceFiles.length})</CardTitle>
          <CardDescription>
            Visible strictly to the seller and administrators; never exposed publicly.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OwnershipEvidenceGroupedViewer evidenceFiles={listing.evidenceFiles} />
        </CardContent>
      </Card>

      {listing.decisions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Decision History</CardTitle>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
