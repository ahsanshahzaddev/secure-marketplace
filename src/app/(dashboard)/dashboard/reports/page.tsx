import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Flag, ShieldCheck } from 'lucide-react'
import { Badge, Card, EmptyState, StatusBadge } from '@/components/ui'
import { formatShortDate } from '@/lib/format'
import { REPORT_REASON_LABELS } from '@/lib/validation/reports'
import { getCurrentActor, listOwnReports } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardReportsPage() {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.accountStatus === 'SUSPENDED') {
    redirect('/auth/status?suspended=1')
  }

  if (actor.accountStatus !== 'VERIFIED') {
    return (
      <Card className="p-6">
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" aria-hidden="true" />}
          title="Verification required"
          description="Only identity-verified accounts can submit and track moderation reports."
          action={
            <Link
              href="/dashboard/verification"
              className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-4 text-sm font-medium text-white hover:bg-[#0c3d68]"
            >
              Complete verification
            </Link>
          }
        />
      </Card>
    )
  }

  const reports = await listOwnReports(actor)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Reports</h1>
        <p className="mt-1 text-sm text-slate-600">
          Track the status of safety or policy reports you submitted to SecureMarket moderators.
        </p>
      </div>

      {reports.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Flag className="h-5 w-5" aria-hidden="true" />}
            title="No reports submitted"
            description="You can report suspicious listings, user profiles, or conversations directly from their detail pages."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => (
            <Card key={report.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{report.targetType}</Badge>
                    <StatusBadge status={report.status} />
                    <span className="text-xs text-slate-500">
                      Submitted {formatShortDate(report.createdAt)}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {report.targetHref ? (
                      <Link href={report.targetHref} className="hover:underline">
                        {report.targetLabel}
                      </Link>
                    ) : (
                      report.targetLabel
                    )}
                  </h2>
                  <p className="text-xs font-medium text-slate-700">
                    Reason: {REPORT_REASON_LABELS[report.reason]}
                  </p>
                </div>
              </div>

              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-wrap break-words text-slate-700">
                {report.details}
              </p>

              {report.resolutionNote ? (
                <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Moderation note: </span>
                  {report.resolutionNote}
                  {report.resolvedAt ? (
                    <span className="ml-2 text-slate-500">
                      ({formatShortDate(report.resolvedAt)})
                    </span>
                  ) : null}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
