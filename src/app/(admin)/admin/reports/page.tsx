import Link from 'next/link'
import { Flag } from 'lucide-react'
import { AdminPaginationLinks } from '@/components/admin/AdminPaginationLinks'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  StatusBadge,
} from '@/components/ui'
import { formatShortDate } from '@/lib/format'
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from '@/lib/validation/reports'
import { listAdminReports, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string
    targetType?: string
    reason?: string
    q?: string
    page?: string
  }>
}) {
  const admin = await requireAdmin()
  const params = await searchParams

  const data = await listAdminReports(admin, {
    status: params.status,
    targetType: params.targetType,
    reason: params.reason,
    q: params.q,
    page: params.page,
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Moderation Reports Queue</h1>
        <p className="mt-1 text-sm text-slate-600">
          Oldest open reports appear first ({data.totalDocs} matching). Conversation logs are
          strictly accessible only inside specific conversation reports.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: '', label: `All (${data.counts.all})` },
          { key: 'OPEN', label: `Open (${data.counts.OPEN})` },
          { key: 'REVIEWING', label: `Reviewing (${data.counts.REVIEWING})` },
          { key: 'RESOLVED', label: `Resolved (${data.counts.RESOLVED})` },
          { key: 'DISMISSED', label: `Dismissed (${data.counts.DISMISSED})` },
        ].map((tab) => {
          const isActive = (params.status ?? '') === tab.key
          const sp = new URLSearchParams()
          if (tab.key) sp.set('status', tab.key)
          if (params.targetType) sp.set('targetType', params.targetType)
          if (params.reason) sp.set('reason', params.reason)
          if (params.q) sp.set('q', params.q)
          const href = sp.toString() ? `/admin/reports?${sp.toString()}` : '/admin/reports'
          return (
            <Link
              key={tab.key || 'all'}
              href={href}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                isActive
                  ? 'border-[#0f4c81] bg-[#0f4c81] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </Link>
          )
        })}
      </div>

      <Card>
        <form method="GET" className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-5">
          <Input
            name="q"
            placeholder="Search details, reporter, target..."
            defaultValue={params.q ?? ''}
            aria-label="Search reports"
            className="sm:col-span-2"
          />

          <Select
            name="targetType"
            defaultValue={params.targetType ?? ''}
            aria-label="Filter by target type"
          >
            <option value="">All Targets</option>
            {REPORT_TARGET_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>

          <Select name="reason" defaultValue={params.reason ?? ''} aria-label="Filter by reason">
            <option value="">All Reasons</option>
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {REPORT_REASON_LABELS[r]}
              </option>
            ))}
          </Select>

          <div className="flex gap-2">
            <Select name="status" defaultValue={params.status ?? ''} aria-label="Filter by status">
              <option value="">All Statuses</option>
              {REPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="primary">
              Apply
            </Button>
          </div>
        </form>

        {data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Flag className="h-5 w-5" aria-hidden="true" />}
              title="No moderation reports found"
              description="Adjust your filters or check back when new user reports arrive."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Report</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Reporter</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs text-slate-600">#{item.id}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <div>
                          <Badge variant="neutral">{item.targetType}</Badge>
                        </div>
                        <span className="max-w-xs truncate font-medium text-slate-900">
                          {item.targetSummary}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {REPORT_REASON_LABELS[item.reason]}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium text-slate-900">{item.reporterName}</p>
                      <p className="text-[11px] text-slate-500">{item.reporterEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-600">
                      {formatShortDate(item.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/reports/${item.id}`}
                        className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-100"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPaginationLinks
          basePath="/admin/reports"
          page={data.page}
          totalPages={data.totalPages}
          params={{
            status: params.status,
            targetType: params.targetType,
            reason: params.reason,
            q: params.q,
          }}
        />
      </Card>
    </div>
  )
}
