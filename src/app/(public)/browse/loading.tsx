import { MarketplaceGridSkeleton } from '@/components/marketplace/MarketplaceGridSkeleton'
import { Skeleton } from '@/components/ui'

export default function BrowseLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-8 md:grid-cols-[260px_1fr]">
        <Skeleton className="hidden h-80 rounded-xl md:block" />
        <MarketplaceGridSkeleton count={6} />
      </div>
    </div>
  )
}
