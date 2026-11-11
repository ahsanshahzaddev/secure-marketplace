import Link from 'next/link'
import { CheckCircle2, Circle } from 'lucide-react'
import { VerificationStatusBanner } from '@/components/dashboard/VerificationStatusBanner'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui'
import { getCurrentActor, getVerificationOverview } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardOverviewPage() {
  const actor = await getCurrentActor()
  const overview = await getVerificationOverview(actor)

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard Overview</h1>
        <p className="mt-1 text-sm text-slate-600">
          Track your identity verification progress and account standing.
        </p>
      </div>

      <VerificationStatusBanner overview={overview} />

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
    </div>
  )
}
