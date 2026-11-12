import Link from 'next/link'
import { ImageOff, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui'
import { formatConditionLabel, formatPkr, formatShortDate } from '@/lib/format'
import type { PublicListingCardDto } from '@/server/services/public-listings'

export function ProductCard({ listing }: { listing: PublicListingCardDto }) {
  return (
    <Link
      href={`/listings/${listing.slugId}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-xl hover:shadow-slate-900/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f4c81]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        {listing.thumbnailFileId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/files/${listing.thumbnailFileId}?variant=thumb`}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-400">
            <ImageOff className="h-8 w-8" aria-hidden="true" />
          </div>
        )}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          <Badge variant="neutral" className="bg-white/95 shadow-xs backdrop-blur-xs">
            {formatConditionLabel(listing.condition)}
          </Badge>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1.5">
          {listing.category ? (
            <p className="text-xs font-medium text-[#0f4c81]">{listing.category.name}</p>
          ) : null}
          <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-[#0f4c81]">
            {listing.title}
          </h3>
          <p className="text-base font-bold text-slate-900">{formatPkr(listing.pricePkr)}</p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
          <span className="inline-flex min-w-0 items-center gap-1 font-medium text-slate-700">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="truncate">{listing.sellerDisplayName}</span>
          </span>
          <span className="shrink-0 text-slate-500">{formatShortDate(listing.createdAt)}</span>
        </div>
      </div>
    </Link>
  )
}
