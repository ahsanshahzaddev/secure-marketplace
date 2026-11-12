import Link from 'next/link'
import { PackageSearch } from 'lucide-react'

export default function ListingNotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700">
        <PackageSearch className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-2xl font-bold text-slate-900">Listing unavailable</h1>
      <p className="mt-2 text-sm text-slate-600">
        This listing could not be found, has already been sold, or is not currently approved for
        public viewing.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/browse"
          className="inline-flex h-10 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
        >
          Browse active listings
        </Link>
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
        >
          Return home
        </Link>
      </div>
    </div>
  )
}
