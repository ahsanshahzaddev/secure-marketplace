import Link from 'next/link'
import Image from 'next/image'
import { ArrowUpRight } from 'lucide-react'

export function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-slate-200/80 bg-slate-950 text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Image
            src="/logo.jpeg"
            alt="SLX"
            width={817}
            height={474}
            className="h-12 w-32 rounded-lg bg-white object-contain p-1"
          />
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
            A focused place to discover useful things, list what you no longer need, and connect
            with people nearby.
          </p>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
            Explore
          </p>
          <div className="flex flex-col items-start gap-2 text-sm">
            <Link href="/" className="inline-flex items-center gap-1 hover:text-white">
              Marketplace <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/browse" className="hover:text-white">
              Browse listings
            </Link>
            <Link href="/auth/register" className="hover:text-white">
              Create an account
            </Link>
          </div>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
            Your space
          </p>
          <div className="flex flex-col items-start gap-2 text-sm">
            <Link href="/dashboard" className="hover:text-white">
              Dashboard
            </Link>
            <Link href="/dashboard/listings/new" className="hover:text-white">
              Sell an item
            </Link>
            <Link href="/auth/login" className="hover:text-white">
              Sign in
            </Link>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-4 text-center text-[11px] text-slate-500 sm:px-6">
        SLX marketplace · Listings, conversations, and local discovery in one place
      </div>
    </footer>
  )
}
