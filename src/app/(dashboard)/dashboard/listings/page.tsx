import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Package, Plus } from 'lucide-react'
import { MyListingsActions } from '@/components/dashboard/MyListingsActions'
import { Badge, Card, CardContent, EmptyState, StatusBadge } from '@/components/ui'
import { cn } from '@/lib/cn'
import { getCurrentActor, listSellerListings } from '@/server/services'

export const dynamic = 'force-dynamic'

const STATUS_TABS = [
  { value: 'ALL', label: 'All' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'UNDER_REVIEW', label: 'Under Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'REMOVED', label: 'Removed' },
] as const

export default async function MyListingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') redirect('/auth/login')
  if (actor.kind !== 'admin' && actor.accountStatus !== 'VERIFIED') {
    redirect('/dashboard/verification')
  }

  const params = await searchParams
  const activeFilter = params.status ?? 'ALL'
  const listings = await listSellerListings(actor, activeFilter)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Listings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Create, submit, withdraw, and revise your product listings.
          </p>
        </div>
        <Link
          href="/dashboard/listings/new"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Listing
        </Link>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => {
          const active = activeFilter === tab.value
          return (
            <Link
              key={tab.value}
              href={tab.value === 'ALL' ? '/dashboard/listings' : `/dashboard/listings?status=${tab.value}`}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'border-[#0f4c81] bg-[#0f4c81] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>

      {listings.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" aria-hidden="true" />}
          title="No listings in this view"
          description="Create a new listing with product photos and ownership evidence to get started."
          action={
            <Link
              href="/dashboard/listings/new"
              className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
            >
              Create First Listing
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {listings.map((item) => (
            <Card key={item.id}>
              <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    {item.coverPhotoId ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/files/${item.coverPhotoId}`}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[11px] text-slate-400">
                        No photo
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/dashboard/listings/${item.id}`}
                        className="truncate text-base font-semibold text-slate-900 hover:text-[#0f4c81] hover:underline"
                      >
                        {item.title}
                      </Link>
                      <StatusBadge status={item.status} />
                      {item.status === 'APPROVED' ? <StatusBadge status={item.availability} /> : null}
                      {item.activeRevision ? (
                        <Badge variant="info">Revision {item.activeRevision.status}</Badge>
                      ) : null}
                    </div>
                    <p className="text-sm font-medium text-slate-800">
                      {item.price !== null ? `PKR ${item.price.toLocaleString()}` : 'Price not set'}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        · {item.categoryName ?? 'Uncategorized'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.submittedAt
                        ? `Submitted ${new Date(item.submittedAt).toLocaleDateString()}`
                        : `Created ${new Date(item.createdAt).toLocaleDateString()}`}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    href={`/dashboard/listings/${item.id}`}
                    className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                  >
                    Details
                  </Link>
                  <MyListingsActions
                    listingId={item.id}
                    status={item.status}
                    availability={item.availability}
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
