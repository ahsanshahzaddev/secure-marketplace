import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, StatusBadge } from '@/components/ui'
import { getCurrentUserSelf } from '@/server/services'
import { StatusActions } from './StatusActions'

export const dynamic = 'force-dynamic'

export default async function AccountStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ suspended?: string; forbidden?: string }>
}) {
  const params = await searchParams
  const user = await getCurrentUserSelf()

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>
              {params.suspended === '1' ? 'Account Suspended' : 'Sign in required'}
            </CardTitle>
            <CardDescription>
              {params.suspended === '1'
                ? 'Your account has been suspended and active sessions have been revoked.'
                : 'Sign in to inspect your account verification status.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Link
              href="/auth/login"
              className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
            >
              Sign in
            </Link>
            <Link
              href="/"
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
            >
              Marketplace
            </Link>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      {params.forbidden === '1' ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          You do not have permission to access that area.
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{user.displayName}</CardTitle>
              <CardDescription>{user.email} · {user.phone}</CardDescription>
            </div>
            <StatusBadge status={user.accountStatus} />
          </div>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-800">Email verification</span>
                {user.emailVerified ? (
                  <Badge variant="success">Verified</Badge>
                ) : (
                  <Badge variant="warning">Pending</Badge>
                )}
              </div>
              {!user.emailVerified ? (
                <Link
                  href="/auth/verify-email"
                  className="mt-2 inline-block text-xs font-medium text-[#0f4c81] hover:underline"
                >
                  Complete email verification →
                </Link>
              ) : null}
            </div>

            <div className="rounded-lg border border-slate-200 p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-800">Phone OTP (Simulated)</span>
                {user.phoneVerified ? (
                  <Badge variant="success">Verified</Badge>
                ) : (
                  <Badge variant="warning">Pending</Badge>
                )}
              </div>
              {!user.phoneVerified ? (
                <Link
                  href="/auth/verify-phone"
                  className="mt-2 inline-block text-xs font-medium text-[#0f4c81] hover:underline"
                >
                  Verify phone number →
                </Link>
              ) : null}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-slate-700">
            {user.accountStatus === 'VERIFIED' ? (
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900">Your account is verified.</p>
                  <p className="mt-1 text-xs text-slate-600">
                    You can access the user dashboard and protected marketplace features.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Link
                      href="/dashboard"
                      className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-xs font-medium text-white hover:bg-[#0c3d68]"
                    >
                      Open Dashboard
                    </Link>
                    {user.role === 'ADMIN' ? (
                      <Link
                        href="/admin"
                        className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-900 hover:bg-slate-50"
                      >
                        Open Admin Portal
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Current status: {user.accountStatus}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Protected marketplace features require an approved VERIFIED account. Complete or
                    review your identity verification application in the dashboard.
                  </p>
                  <div className="mt-3">
                    <Link
                      href="/dashboard/verification"
                      className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-xs font-medium text-white hover:bg-[#0c3d68]"
                    >
                      Go to Identity Verification
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <StatusActions />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
