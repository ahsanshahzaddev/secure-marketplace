import Link from 'next/link'

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <p className="font-semibold text-slate-900">SecureMarket</p>
          <p className="mt-1 text-xs text-slate-500">
            Two-gate trust classifieds prototype. In-platform messaging only; no online payments or
            delivery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <Link href="/" className="hover:text-slate-900">
            Marketplace
          </Link>
          <Link href="/browse" className="hover:text-slate-900">
            Browse Listings
          </Link>
          <Link href="/auth" className="hover:text-slate-900">
            Account Access
          </Link>
          <Link href="/dashboard" className="hover:text-slate-900">
            User Dashboard
          </Link>
          <Link href="/admin" className="hover:text-slate-900">
            Admin Portal
          </Link>
        </div>
      </div>
    </footer>
  )
}
