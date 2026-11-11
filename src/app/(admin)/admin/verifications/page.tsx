import Link from 'next/link'
import { FileCheck2 } from 'lucide-react'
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
import { listVerificationApplications, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminVerificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; search?: string; sort?: string; page?: string }>
}) {
  const admin = await requireAdmin()
  const params = await searchParams

  const data = await listVerificationApplications(admin, {
    status: params.status,
    search: params.search,
    sort: params.sort,
    page: params.page,
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Verification Review Queue</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review submitted identity applications ({data.totalDocs} total matching). CNIC numbers and
          private documents are visible only inside each detail view.
        </p>
      </div>

      <Card>
        <form method="GET" className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <Input
              name="search"
              placeholder="Search by applicant name or email..."
              defaultValue={params.search ?? ''}
              aria-label="Search applications"
            />
          </div>
          <Select name="status" defaultValue={params.status ?? 'ALL'} aria-label="Filter by status">
            <option value="ALL">All Statuses</option>
            <option value="SUBMITTED">Submitted (Pending)</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="MORE_INFO_REQUIRED">More Info Required</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </Select>
          <div className="flex gap-2">
            <Select name="sort" defaultValue={params.sort ?? 'newest'} aria-label="Sort by date">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </Select>
            <Button type="submit" variant="primary">
              Apply
            </Button>
          </div>
        </form>

        {data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<FileCheck2 className="h-5 w-5" aria-hidden="true" />}
              title="No verification applications found"
              description="Try clearing filters or wait for applicants to submit verification requests."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Applicant</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Attempt</th>
                  <th className="px-4 py-3">Pre-Check (Simulated)</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.applicantName}</p>
                      <p className="text-xs text-slate-500">{item.applicantDisplayName}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{item.applicantEmail}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(item.submittedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-slate-700">#{item.attemptNumber}</td>
                    <td className="px-4 py-3">
                      {item.preCheckPassed === null ? (
                        <Badge variant="neutral">N/A</Badge>
                      ) : item.preCheckPassed ? (
                        <Badge variant="info">Passed (Sim)</Badge>
                      ) : (
                        <Badge variant="warning">Flagged (Sim)</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/verifications/${item.id}`}
                        className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPaginationLinks
          basePath="/admin/verifications"
          page={data.page}
          totalPages={data.totalPages}
          params={{
            status: params.status,
            search: params.search,
            sort: params.sort,
          }}
        />
      </Card>
    </div>
  )
}
