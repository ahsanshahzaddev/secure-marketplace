import Link from 'next/link'
import { Users } from 'lucide-react'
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
import { listAdminUsers, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string
    role?: string
    search?: string
    sort?: string
    page?: string
  }>
}) {
  const admin = await requireAdmin()
  const params = await searchParams

  const data = await listAdminUsers(admin, {
    status: params.status,
    role: params.role,
    search: params.search,
    sort: params.sort,
    page: params.page,
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">User Management</h1>
        <p className="mt-1 text-sm text-slate-600">
          View registered accounts ({data.totalDocs} total matching). Password hashes, session
          tokens, and private KYC documents are never exposed here.
        </p>
      </div>

      <Card>
        <form method="GET" className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-5">
          <div className="sm:col-span-2">
            <Input
              name="search"
              placeholder="Search by name or email..."
              defaultValue={params.search ?? ''}
              aria-label="Search users"
            />
          </div>
          <Select name="status" defaultValue={params.status ?? 'ALL'} aria-label="Filter by status">
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="MORE_INFO_REQUIRED">More Info Required</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </Select>
          <Select name="role" defaultValue={params.role ?? 'ALL'} aria-label="Filter by role">
            <option value="ALL">All Roles</option>
            <option value="USER">USER</option>
            <option value="ADMIN">ADMIN</option>
          </Select>
          <div className="flex gap-2">
            <Select name="sort" defaultValue={params.sort ?? 'newest'} aria-label="Sort users">
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="name">Name (A-Z)</option>
            </Select>
            <Button type="submit" variant="primary">
              Apply
            </Button>
          </div>
        </form>

        {data.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title="No users found"
              description="Try clearing search or filter criteria."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{u.fullName}</p>
                      <p className="text-xs text-slate-500">{u.displayName}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{u.email}</td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{u.phone}</td>
                    <td className="px-4 py-3">
                      <Badge variant={u.role === 'ADMIN' ? 'info' : 'neutral'}>{u.role}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.accountStatus} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/users/${u.id}`}
                        className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <AdminPaginationLinks
          basePath="/admin/users"
          page={data.page}
          totalPages={data.totalPages}
          params={{
            status: params.status,
            role: params.role,
            search: params.search,
            sort: params.sort,
          }}
        />
      </Card>
    </div>
  )
}
