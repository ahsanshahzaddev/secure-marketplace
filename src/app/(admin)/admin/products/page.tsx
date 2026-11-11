import Link from 'next/link'
import { Package } from 'lucide-react'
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
import { listAdminCategories, listAdminProducts, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string
    categoryId?: string
    sellerId?: string
    search?: string
    sort?: string
    page?: string
  }>
}) {
  const admin = await requireAdmin()
  const params = await searchParams

  const [data, categories] = await Promise.all([
    listAdminProducts(admin, {
      status: params.status,
      categoryId: params.categoryId,
      sellerId: params.sellerId,
      search: params.search,
      sort: params.sort,
      page: params.page,
    }),
    listAdminCategories(admin),
  ])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Product Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse and moderate all marketplace listings ({data.totalDocs} matching). Suspending a
            seller hides their approved listings from public visibility without modifying listing rows.
          </p>
        </div>
        <Link
          href="/admin/products/review"
          className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
        >
          Open Product Review Queue →
        </Link>
      </div>

      <Card>
        <form method="GET" className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-6">
          <div className="sm:col-span-2">
            <Input
              name="search"
              placeholder="Search title or seller..."
              defaultValue={params.search ?? ''}
              aria-label="Search products"
            />
          </div>
          <Select name="status" defaultValue={params.status ?? 'ALL'} aria-label="Filter by status">
            <option value="ALL">All Statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING">Pending</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="DRAFT">Draft</option>
            <option value="REJECTED">Rejected</option>
            <option value="REMOVED">Removed</option>
          </Select>
          <Select
            name="categoryId"
            defaultValue={params.categoryId ?? ''}
            aria-label="Filter by category"
          >
            <option value="">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={String(cat.id)}>
                {cat.name} {cat.isActive ? '' : '(Inactive)'}
              </option>
            ))}
          </Select>
          <Input
            name="sellerId"
            type="number"
            min={1}
            placeholder="Seller ID"
            defaultValue={params.sellerId ?? ''}
            aria-label="Filter by seller ID"
          />
          <div className="flex gap-2">
            <Select name="sort" defaultValue={params.sort ?? 'newest'} aria-label="Sort listings">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="price_asc">Price low → high</option>
              <option value="price_desc">Price high → low</option>
            </Select>
            <Button type="submit" variant="primary">
              Apply
            </Button>
          </div>
        </form>

        {data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Package className="h-5 w-5" aria-hidden="true" />}
              title="No products matched filters"
              description="Try clearing search criteria or status filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Listing</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Seller</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {item.coverPhotoId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/files/${item.coverPhotoId}`}
                            alt={item.title}
                            className="h-11 w-11 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xs text-slate-400">
                            N/A
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{item.title}</p>
                          <p className="text-xs text-slate-500">
                            #{item.id} · {item.condition ?? 'Condition unset'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <p className="font-medium text-slate-900">
                        {item.categoryName ?? 'Uncategorized'}
                      </p>
                      {!item.categoryIsActive && item.categoryId ? (
                        <Badge variant="neutral">Inactive category</Badge>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold text-slate-900">
                      {item.price !== null ? `PKR ${item.price.toLocaleString()}` : 'Unset'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-slate-900">
                        {item.sellerDisplayName} (#{item.sellerId})
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="text-slate-500">{item.sellerEmail}</span>
                        {item.sellerAccountStatus === 'SUSPENDED' ? (
                          <Badge variant="danger">Suspended</Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge status={item.status} />
                        <StatusBadge status={item.availability} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/products/${item.id}`}
                        className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                      >
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <AdminPaginationLinks
              basePath="/admin/products"
              page={data.page}
              totalPages={data.totalPages}
              params={{
                status: params.status,
                categoryId: params.categoryId,
                sellerId: params.sellerId,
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
