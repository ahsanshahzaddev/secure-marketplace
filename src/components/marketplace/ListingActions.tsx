import Link from 'next/link'
import { Lock, ShieldAlert } from 'lucide-react'
import type { AccountStatus } from '@/server/services/actor'

/**
 * Phase 8 extension point for verified buyer-to-seller messaging and listing reporting.
 * Phase 7 keeps this slot intentionally free of fake messaging forms:
 * - Anonymous visitors see a functional sign-in CTA.
 * - Authenticated unverified users see a verification CTA.
 * - Verified users/admins currently render nothing until Phase 8 wires messaging/reports.
 */
export function ListingActions({
  listingSlugId,
  viewer,
}: {
  listingId: number
  listingSlugId: string
  sellerId: number
  viewer: {
    kind: 'anonymous' | 'user' | 'admin'
    userId: number | null
    accountStatus: AccountStatus | null
  }
}) {
  if (viewer.kind === 'anonymous') {
    const nextUrl = encodeURIComponent(`/listings/${listingSlugId}`)
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#0f4c81]" aria-hidden="true" />
          <div className="space-y-2 text-sm">
            <p className="font-medium text-slate-900">Sign in to connect with verified sellers</p>
            <p className="text-xs leading-relaxed text-slate-600">
              SecureMarket requires identity-verified accounts before buyer inquiries are enabled.
            </p>
            <Link
              href={`/auth/login?next=${nextUrl}`}
              className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-3.5 text-xs font-medium text-white hover:bg-[#0c3d68]"
            >
              Sign in to continue
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (viewer.accountStatus !== 'VERIFIED' && viewer.kind !== 'admin') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
          <div className="space-y-2 text-sm">
            <p className="font-medium text-amber-950">Identity verification required</p>
            <p className="text-xs leading-relaxed text-amber-900">
              Complete your CNIC & selfie verification to unlock verified buyer and seller actions.
            </p>
            <Link
              href="/dashboard/verification"
              className="inline-flex h-9 items-center rounded-lg border border-amber-400 bg-white px-3.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
            >
              Complete verification
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return null
}
