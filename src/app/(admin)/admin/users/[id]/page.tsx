import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { UserModerationClient } from '@/components/admin/UserModerationClient'
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui'
import { getAdminUserDetail, NotFoundError, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const admin = await requireAdmin()
  const { id } = await params
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    notFound()
  }

  let user
  try {
    user = await getAdminUserDetail(admin, numericId)
  } catch (err) {
    if (err instanceof NotFoundError) notFound()
    throw err
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/users"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Users
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {user.fullName} ({user.displayName})
          </h1>
          <p className="text-sm text-slate-600">
            User #{user.id} · Registered {new Date(user.createdAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={user.role === 'ADMIN' ? 'info' : 'neutral'}>{user.role}</Badge>
          <StatusBadge status={user.accountStatus} />
        </div>
      </div>

      {user.accountStatus === 'SUSPENDED' && user.suspensionReason ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="font-semibold">Account Suspended</p>
          <p className="mt-1">Reason: {user.suspensionReason}</p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile &amp; Contact Status</CardTitle>
            <CardDescription>Sensitive authentication hashes are never exposed.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Email</p>
              <p className="font-medium text-slate-900">{user.email}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Phone</p>
              <p className="font-medium text-slate-900">{user.phone}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">City</p>
              <p className="font-medium text-slate-900">{user.city ?? '—'}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Verified At</p>
              <p className="font-medium text-slate-900">
                {user.verifiedAt ? new Date(user.verifiedAt).toLocaleString() : 'Not verified'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Email Verification</p>
              <Badge variant={user.emailVerifiedAt ? 'success' : 'warning'}>
                {user.emailVerifiedAt ? 'Verified' : 'Pending'}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-slate-500">Phone Verification (Simulated)</p>
              <Badge variant={user.phoneVerifiedAt ? 'success' : 'warning'}>
                {user.phoneVerifiedAt ? 'Verified' : 'Pending'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <UserModerationClient
          targetUserId={user.id}
          targetRole={user.role}
          targetStatus={user.accountStatus}
          currentAdminId={admin.userId}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Verification Applications</CardTitle>
          <CardDescription>
            All identity verification attempts submitted by this user.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {user.applications.length === 0 ? (
            <p className="text-sm text-slate-600">No verification applications submitted yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {user.applications.map((app) => (
                <li key={app.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-medium text-slate-900">
                      Application #{app.id} — Attempt #{app.attemptNumber}
                    </p>
                    <p className="text-xs text-slate-500">
                      Submitted {new Date(app.submittedAt).toLocaleString()} · {app.decisionsCount}{' '}
                      decision(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={app.status} />
                    <Link
                      href={`/admin/verifications/${app.id}`}
                      className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                    >
                      Open Application
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
