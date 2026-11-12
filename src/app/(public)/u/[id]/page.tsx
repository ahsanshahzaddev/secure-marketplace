import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Calendar, ChevronRight, MapPin, PackageOpen, ShieldCheck } from 'lucide-react'
import type { Metadata } from 'next'
import { ProductCard } from '@/components/marketplace/ProductCard'
import { ReportDialogButton } from '@/components/reports/ReportDialogButton'
import { Avatar, Badge, Card, EmptyState } from '@/components/ui'
import { formatMonthYear } from '@/lib/format'
import { getCurrentActor, getPublicSellerProfile } from '@/server/services'

export const dynamic = 'force-dynamic'

function parseSellerId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw.trim())) return null
  const num = Number(raw.trim())
  return Number.isSafeInteger(num) ? num : null
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>
}): Promise<Metadata> {
  const { id } = await params
  const sellerId = parseSellerId(id)
  if (!sellerId) {
    return { title: 'Profile Not Found | SecureMarket' }
  }
  const result = await getPublicSellerProfile(sellerId).catch(() => null)
  if (!result) {
    return { title: 'Profile Not Found | SecureMarket' }
  }
  return {
    title: `${result.profile.displayName} — Verified Seller | SecureMarket`,
    description: `Public profile and active approved listings for verified SecureMarket seller ${result.profile.displayName}.`,
  }
}

export default async function PublicSellerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const sellerId = parseSellerId(id)
  if (!sellerId) {
    notFound()
  }

  const [data, actor] = await Promise.all([
    getPublicSellerProfile(sellerId).catch(() => null),
    getCurrentActor(),
  ])
  if (!data) {
    notFound()
  }

  const { profile, listings, totalListings } = data
  const canReportSeller =
    actor.kind === 'user' && actor.accountStatus === 'VERIFIED' && actor.userId !== profile.id

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-600">
        <Link href="/" className="hover:text-slate-900 hover:underline">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <Link href="/browse" className="hover:text-slate-900 hover:underline">
          Marketplace
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span className="font-medium text-slate-900">{profile.displayName}</span>
      </nav>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <Avatar
              name={profile.displayName}
              src={
                profile.avatarFileId
                  ? `/api/files/${profile.avatarFileId}?variant=thumb`
                  : null
              }
              size="lg"
              verified
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold text-slate-900">{profile.displayName}</h1>
                <Badge variant="success">
                  <ShieldCheck className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                  Verified Identity
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  Member since {formatMonthYear(profile.memberSince)}
                </span>
                {profile.city ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {profile.city}
                  </span>
                ) : null}
              </div>

              {profile.bio ? (
                <p className="max-w-2xl pt-1 text-sm leading-relaxed whitespace-pre-wrap break-words text-slate-700">
                  {profile.bio}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col items-start gap-3 sm:items-end">
            <div className="shrink-0 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 sm:max-w-xs">
              <p className="font-semibold">What identity verification covers</p>
              <p className="mt-1 leading-relaxed text-emerald-900">
                This user completed email, phone, CNIC, and selfie review by a SecureMarket
                administrator. Always inspect items in person before payment.
              </p>
            </div>
            {canReportSeller ? (
              <ReportDialogButton
                targetType="USER"
                targetId={profile.id}
                buttonLabel="Report seller"
                variant="outline"
                size="sm"
              />
            ) : null}
          </div>
        </div>
      </Card>

      <section aria-labelledby="seller-listings-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="seller-listings-heading" className="text-xl font-bold text-slate-900">
            Active approved listings ({totalListings})
          </h2>
        </div>

        {listings.length === 0 ? (
          <EmptyState
            icon={<PackageOpen className="h-5 w-5" aria-hidden="true" />}
            title="No active listings right now"
            description="This verified member does not currently have any active public listings."
            action={
              <Link
                href="/browse"
                className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 hover:bg-slate-50"
              >
                Browse other listings
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <ProductCard key={listing.id} listing={listing} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
