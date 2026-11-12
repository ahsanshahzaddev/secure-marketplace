import { MarketplaceGridSkeleton } from '@/components/marketplace/MarketplaceGridSkeleton'
import { Skeleton } from '@/components/ui'

export default function PublicHomeLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">
      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-4 h-10 w-3/4" />
        <Skeleton className="mt-3 h-4 w-2/3" />
        <Skeleton className="mt-6 h-11 w-full max-w-lg" />
      </div>
      <MarketplaceGridSkeleton count={8} />
    </div>
  )
}
