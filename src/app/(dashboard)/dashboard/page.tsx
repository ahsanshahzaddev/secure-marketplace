import Link from 'next/link'
import { CheckCircle2, Circle, Clock, ExternalLink, Package } from 'lucide-react'
import { VerificationStatusBanner } from '@/components/dashboard/VerificationStatusBanner'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui'
import { formatShortDate } from '@/lib/format'
import {
  getCurrentActor,
  getUserDashboardSummary,
  getVerificationOverview,
} from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardOverviewPage() {
  const actor = await getCurrentActor()
  const [overview, summary] = await Promise.all([
    getVerificationOverview(actor),
    getUserDashboardSummary(actor),
  ])

  const milestones = [
    { label: 'Email address verified', done: overview.emailVerified, href: '/auth/verify-email' },
    { label: 'Phone OTP verified (simulated)', done: overview.phoneVerified, href: '/auth/verify-phone' },
    {
      label: 'CNIC front & back uploaded',
      done: Boolean(overview.activeFiles.cnicFront && overview.activeFiles.cnicBack) || overview.accountStatus === 'VERIFIED',
      href: '/dashboard/verification',
    },
    {
      label: 'Selfie captured',
      done: Boolean(overview.activeFiles.selfie) || overview.accountStatus === 'VERIFIED',
      href: '/dashboard/verification',
    },
    {
      label: 'Device passkey registered (WebAuthn)',
      done: overview.passkeys.length > 0,
      href: '/dashboard/verification',
    },
    {
      label: 'Application submitted & reviewed',
      done: overview.accountStatus === 'VERIFIED',
      href: '/dashboard/verification',
    },
  ]

  const isVerified = overview.accountStatus === 'VERIFIED'

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard Overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your identity verification progress, listing moderation status, and recent account
            activity.
          </p>
        </div>

        {isVerified && actor.kind !== 'anonymous' ? (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/u/${actor.userId}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              Public profile
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard/listings/new"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f4c81] px-3.5 text-xs font-medium text-white hover:bg-[#0c3d68]"
            >
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              New listing
            </Link>
          </div>
        ) : null}
      </div>

      <VerificationStatusBanner overview={overview} />

      {isVerified ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">Live Public</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {summary.listingCounts.approvedActive}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">In Review</p>
            <p className="mt-1 text-2xl font-bold text-[#0f4c81]">
              {summary.listingCounts.pending + summary.listingCounts.underReview}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">Drafts / Rejected</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {summary.listingCounts.draft + summary.listingCounts.rejected}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">Sold</p>
            <p className="mt-1 text-2xl font-bold text-slate-700">
              {summary.listingCounts.approvedSold}
            </p>
          </Card>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Verification Checklist</CardTitle>
            <CardDescription>
              Every requirement is validated server-side before submission.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100">
              {milestones.map((item) => (
                <li key={item.label} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    {item.done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-hidden="true" />
                    )}
                    <span className={item.done ? 'font-medium text-slate-900' : 'text-slate-600'}>
                      {item.label}
                    </span>
                  </div>
                  {item.done ? (
                    <Badge variant="success">Complete</Badge>
                  ) : (
                    <Link
                      href={item.href}
                      className="text-xs font-medium text-[#0f4c81] hover:underline"
                    >
                      Complete →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>
              Updates from your verification submissions and listings.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {summary.recentActivity.length === 0 ? (
              <p className="py-4 text-sm text-slate-600">
                No recent verification or listing activity recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {summary.recentActivity.map((item) => (
                  <li key={item.id} className="py-3">
                    <Link
                      href={item.href}
                      className="group flex items-start justify-between gap-3 rounded-md hover:bg-slate-50/60"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="truncate text-sm font-medium text-slate-900 group-hover:text-[#0f4c81]">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-600">{item.detail}</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-500">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatShortDate(item.timestamp)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
