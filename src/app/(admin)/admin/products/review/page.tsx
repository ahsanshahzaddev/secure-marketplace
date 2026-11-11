import Link from 'next/link'
import { ClipboardCheck } from 'lucide-react'
import { AdminPaginationLinks } from '@/components/admin/AdminPaginationLinks'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  StatusBadge,
} from '@/components/ui'
import { listAdminProductReviewQueue, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminProductReviewQueuePage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string
    status?: string
    search?: string
    sort?: string
    page?: string
  }>
}) {
  const admin = await requireAdmin()
  const params = await searchParams

  const data = await listAdminProductReviewQueue(admin, {
    type: params.type,
    status: params.status,
    search: params.search,
    sort: params.sort,
    page: params.page,
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Product Review Queue</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review pending new listings and material listing revisions ({data.totalDocs} open in queue).
          Sorted oldest first by default so older submissions are processed fairly.
        </p>
      </div>

      <Card>
        <form method="GET" className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-5">
          <div className="sm:col-span-2">
            <Input
              name="search"
              placeholder="Search by product title or seller..."
              defaultValue={params.search ?? ''}
              aria-label="Search product review queue"
            />
          </div>
          <Select name="type" defaultValue={params.type ?? 'ALL'} aria-label="Filter by submission type">
            <option value="ALL">All Submissions</option>
            <option value="NEW_LISTING">New Listings Only</option>
            <option value="REVISION">Revisions Only</option>
          </Select>
          <Select name="status" defaultValue={params.status ?? 'ALL'} aria-label="Filter by review status">
            <option value="ALL">Pending &amp; Under Review</option>
            <option value="PENDING">Pending Only</option>
            <option value="UNDER_REVIEW">Under Review Only</option>
          </Select>
          <div className="flex gap-2">
            <Select name="sort" defaultValue={params.sort ?? 'oldest'} aria-label="Sort queue">
              <option value="oldest">Oldest first</option>
              <option value="newest">Newest first</option>
            </Select>
            <Button type="submit" variant="primary">
              Apply
            </Button>
          </div>
        </form>

        {data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" aria-hidden="true" />}
              title="No submissions awaiting review"
              description="Try clearing filters or check back once verified sellers submit new listings or revisions."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Category / Price</th>
                  <th className="px-4 py-3">Seller</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => {
                  const detailHref =
                    item.kind === 'NEW_LISTING'
                      ? `/admin/products/review/listing/${item.id}`
                      : `/admin/products/review/revision/${item.id}`
                  return (
                    <tr key={`${item.kind}-${item.id}`} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.kind === 'NEW_LISTING' ? (
                          <Badge variant="info">New Listing</Badge>
                        ) : (
                          <Badge variant="warning">Revision #{item.id}</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{item.title}</p>
                        {item.kind === 'REVISION' && item.currentListingTitle ? (
                          <p className="text-xs text-slate-500">
                            Live listing #{item.listingId}: {item.currentListingTitle}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500">Listing #{item.listingId}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <p className="font-medium text-slate-900">
                          {item.categoryName ?? 'Uncategorized'}
                        </p>
                        <p>
                          {item.price !== null
                            ? `PKR ${item.price.toLocaleString()}`
                            : 'Price unset'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-slate-900">{item.sellerDisplayName}</p>
                        <p className="text-slate-500">{item.sellerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {new Date(item.submittedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={detailHref}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <AdminPaginationLinks
              basePath="/admin/products/review"
              page={data.page}
              totalPages={data.totalPages}
              params={{
                type: params.type,
                status: params.status,
                search: params.search,
                sort: params.sort,
              }}
            />
          </div>
        )}
      </Card>
    </div>
  )
}
