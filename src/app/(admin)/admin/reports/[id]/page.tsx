import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ExternalLink, MessageSquare, ShieldAlert } from 'lucide-react'
import { AdminReportActionsClient } from '@/components/admin/AdminReportActionsClient'
import { Badge, Card, CardContent, CardHeader, CardTitle, StatusBadge } from '@/components/ui'
import { formatPkr, formatShortDate } from '@/lib/format'
import { REPORT_REASON_LABELS } from '@/lib/validation/reports'
import { getAdminReportDetail, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const admin = await requireAdmin()
  const { id } = await params
  const reportId = Number(id)
  if (!Number.isInteger(reportId) || reportId <= 0) {
    notFound()
  }

  const report = await getAdminReportDetail(admin, reportId).catch(() => null)
  if (!report) {
    notFound()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/admin/reports"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to reports queue
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">Report #{report.id}</h1>
            <Badge variant="neutral">{report.targetType}</Badge>
            <StatusBadge status={report.status} />
          </div>
          <p className="text-xs text-slate-600">
            Submitted {formatShortDate(report.createdAt)} · Reason:{' '}
            <span className="font-semibold text-slate-900">
              {REPORT_REASON_LABELS[report.reason]}
            </span>
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Reporter's Claim */}
          <Card>
            <CardHeader>
              <CardTitle>Submitted Report Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-lg bg-slate-50 p-4 text-sm whitespace-pre-wrap break-words text-slate-800">
                {report.details}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Reporter:{' '}
                  <Link
                    href={report.reporter.adminHref}
                    className="font-semibold text-[#0f4c81] hover:underline"
                  >
                    {report.reporter.displayName} ({report.reporter.email})
                  </Link>
                </span>
                <StatusBadge status={report.reporter.accountStatus} />
              </div>
            </CardContent>
          </Card>

          {/* Target-specific detail */}
          {report.targetListing ? (
            <Card>
              <CardHeader>
                <CardTitle>Reported Listing</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">{report.targetListing.title}</p>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={report.targetListing.status} />
                    <StatusBadge status={report.targetListing.availability} />
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Price: {formatPkr(report.targetListing.pricePkr)} · Seller:{' '}
                  <Link
                    href={`/admin/users/${report.targetListing.sellerId}`}
                    className="font-medium text-[#0f4c81] hover:underline"
                  >
                    {report.targetListing.sellerName}
                  </Link>
                </p>
                <div className="pt-1">
                  <Link
                    href={report.targetListing.adminHref}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c81] hover:underline"
                  >
                    Inspect listing in Product Management
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {report.targetUser ? (
            <Card>
              <CardHeader>
                <CardTitle>Reported User Account</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{report.targetUser.displayName}</p>
                    <p className="text-xs text-slate-600">
                      {report.targetUser.fullName} · {report.targetUser.email}
                    </p>
                  </div>
                  <StatusBadge status={report.targetUser.accountStatus} />
                </div>
                <div className="pt-1">
                  <Link
                    href={report.targetUser.adminHref}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0f4c81] hover:underline"
                  >
                    Open full user profile
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {report.targetConversation ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
                  Reported Conversation Transcript (Scoped Moderation View)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Privacy scope enforced: only messages inside Conversation #
                    {report.targetConversation.id} are shown for reviewing this report.
                  </span>
                </div>

                <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-3">
                  <div>
                    <p className="font-semibold text-slate-700">Listing</p>
                    <Link
                      href={report.targetConversation.listingAdminHref}
                      className="font-medium text-[#0f4c81] hover:underline"
                    >
                      {report.targetConversation.listingTitle}
                    </Link>
                    <div className="mt-1">
                      <StatusBadge status={report.targetConversation.listingStatus} />
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">Buyer</p>
                    <Link
                      href={report.targetConversation.buyerAdminHref}
                      className="font-medium text-[#0f4c81] hover:underline"
                    >
                      {report.targetConversation.buyerName}
                    </Link>
                    <p className="text-slate-500">{report.targetConversation.buyerEmail}</p>
                    <div className="mt-1">
                      <StatusBadge status={report.targetConversation.buyerAccountStatus} />
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">Seller</p>
                    <Link
                      href={report.targetConversation.sellerAdminHref}
                      className="font-medium text-[#0f4c81] hover:underline"
                    >
                      {report.targetConversation.sellerName}
                    </Link>
                    <p className="text-slate-500">{report.targetConversation.sellerEmail}</p>
                    <div className="mt-1">
                      <StatusBadge status={report.targetConversation.sellerAccountStatus} />
                    </div>
                  </div>
                </div>

                <div className="max-h-96 space-y-2.5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3">
                  {report.targetConversation.messages.length === 0 ? (
                    <p className="text-xs text-slate-500">No messages recorded in this thread.</p>
                  ) : (
                    report.targetConversation.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {msg.senderName}{' '}
                            <Badge variant="neutral" className="ml-1">
                              {msg.senderRole}
                            </Badge>
                          </span>
                          <span className="text-[11px] text-slate-500">
                            #{msg.id} · {new Date(msg.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm whitespace-pre-wrap break-words text-slate-800">
                          {msg.body}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}

          <AdminReportActionsClient report={report} />
        </div>

        {/* Related reports sidebar */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Related Reports on Target ({report.relatedReports.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {report.relatedReports.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No other reports filed against this same target.
                </p>
              ) : (
                <ul className="space-y-2">
                  {report.relatedReports.map((rel) => (
                    <li
                      key={rel.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/admin/reports/${rel.id}`}
                          className="font-semibold text-[#0f4c81] hover:underline"
                        >
                          Report #{rel.id}
                        </Link>
                        <StatusBadge status={rel.status} />
                      </div>
                      <p className="mt-1 text-slate-700">{REPORT_REASON_LABELS[rel.reason]}</p>
                      <p className="text-[11px] text-slate-500">
                        By {rel.reporterName} · {formatShortDate(rel.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
