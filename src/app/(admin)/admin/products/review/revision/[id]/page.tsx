import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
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
import { getAdminRevisionReviewDetail, NotFoundError, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

function DiffBadge({ changed }: { changed: boolean }) {
  if (!changed) return null
  return <Badge variant="warning">Modified</Badge>
}

export default async function AdminRevisionReviewDetailPage({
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

  let revision
  try {
    revision = await getAdminRevisionReviewDetail(admin, numericId)
  } catch (error) {
    if (error instanceof NotFoundError) notFound()
    throw error
  }

  const titleChanged = revision.current.title !== revision.proposed.title
  const descChanged = revision.current.description !== revision.proposed.description
  const categoryChanged = revision.current.categoryId !== revision.proposed.categoryId
  const serialChanged = (revision.current.serialNumber ?? '') !== (revision.proposed.serialNumber ?? '')
  const notesChanged =
    (revision.current.ownershipNotes ?? '') !== (revision.proposed.ownershipNotes ?? '')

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
            <h1 className="text-2xl font-bold text-slate-900">Review Revision #{revision.id}</h1>
            <Badge variant="warning">Material Revision</Badge>
            <StatusBadge status={revision.status} />
          </div>
          <p className="text-xs text-slate-500">
            Parent Listing #{revision.listingId} · Submitted{' '}
            {new Date(revision.createdAt).toLocaleString()}
          </p>
        </div>

        <Link
          href={`/admin/products/${revision.listingId}`}
          className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
        >
          View Parent Product #{revision.listingId}
        </Link>
      </div>

      <ProductReviewActionsClient
        kind="revision"
        targetId={revision.id}
        status={revision.status}
        targetLabel={revision.proposed.title}
      />

      <Card>
        <CardHeader>
          <CardTitle>Seller Summary</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 text-sm">
          <div>
            <p className="font-semibold text-slate-900">
              {revision.seller.displayName} ({revision.seller.fullName})
            </p>
            <p className="text-xs text-slate-600">
              {revision.seller.email} · {revision.seller.phone} · Approved listings:{' '}
              {revision.seller.approvedListingsCount}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={revision.seller.accountStatus} />
            <Link
              href={`/admin/users/${revision.seller.id}`}
              className="text-xs font-medium text-[#0f4c81] hover:underline"
            >
              Inspect seller →
            </Link>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Current Approved Listing</CardTitle>
            <CardDescription>Live state currently visible in the marketplace.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <p className="text-xs font-medium text-slate-500">Title</p>
              <p className="mt-0.5 font-semibold text-slate-900">{revision.current.title}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Category</p>
              <p className="mt-0.5 text-slate-800">
                {revision.current.categoryName ?? 'Uncategorized'}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Description</p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
                {revision.current.description}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-500">Serial Number</p>
                <p className="mt-0.5 font-mono text-xs text-slate-800">
                  {revision.current.serialNumber ?? 'None'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Ownership Notes</p>
                <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-800">
                  {revision.current.ownershipNotes ?? 'None'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-200">
          <CardHeader>
            <CardTitle>Proposed Revision</CardTitle>
            <CardDescription>Changes staged for approval (highlighted if modified).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-slate-500">Title</p>
                <DiffBadge changed={titleChanged} />
              </div>
              <p className="mt-0.5 font-semibold text-slate-900">{revision.proposed.title}</p>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-slate-500">Category</p>
                <DiffBadge changed={categoryChanged} />
                {!revision.proposed.categoryIsActive ? (
                  <Badge variant="danger">Inactive</Badge>
                ) : null}
              </div>
              <p className="mt-0.5 text-slate-800">
                {revision.proposed.categoryName ?? 'Uncategorized'}
              </p>
              {revision.proposed.categoryCreator ? (
                <p className="text-[11px] text-slate-500">
                  Created by {revision.proposed.categoryCreator.displayName} (
                  {revision.proposed.categoryCreator.email})
                </p>
              ) : null}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-slate-500">Description</p>
                <DiffBadge changed={descChanged} />
              </div>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs text-slate-800">
                {revision.proposed.description}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium text-slate-500">Serial Number</p>
                  <DiffBadge changed={serialChanged} />
                </div>
                <p className="mt-0.5 font-mono text-xs text-slate-800">
                  {revision.proposed.serialNumber ?? 'None'}
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-medium text-slate-500">Ownership Notes</p>
                  <DiffBadge changed={notesChanged} />
                </div>
                <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-800">
                  {revision.proposed.ownershipNotes ?? 'None'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Current Photos ({revision.current.photos.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <ListingPhotosGallery photos={revision.current.photos} />
          </CardContent>
        </Card>

        <Card className="border-amber-200">
          <CardHeader>
            <CardTitle>Proposed Photos ({revision.proposed.photos.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <ListingPhotosGallery photos={revision.proposed.photos} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              Current Ownership Evidence ({revision.current.evidenceFiles.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <OwnershipEvidenceGroupedViewer evidenceFiles={revision.current.evidenceFiles} />
          </CardContent>
        </Card>

        <Card className="border-amber-200">
          <CardHeader>
            <CardTitle>
              Proposed Ownership Evidence ({revision.proposed.evidenceFiles.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <OwnershipEvidenceGroupedViewer evidenceFiles={revision.proposed.evidenceFiles} />
          </CardContent>
        </Card>
      </div>

      {revision.decisions.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Revision Decision History</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {revision.decisions.map((decision, idx) => (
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
