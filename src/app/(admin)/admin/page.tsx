import Link from 'next/link'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSearch,
  Flag,
  FolderTree,
  GitPullRequest,
  Package,
  PackageCheck,
  PackageX,
  ShieldAlert,
  Trash2,
  UserX,
  Users,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui'
import { getAdminDashboardStats, requireAdmin } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminDashboardPage() {
  const admin = await requireAdmin()
  const stats = await getAdminDashboardStats(admin)

  const cards = [
    {
      label: 'Total Registered Users',
      value: stats.totalUsers,
      href: '/admin/users',
      icon: Users,
      tone: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Verified Users',
      value: stats.verifiedUsers,
      href: '/admin/users?status=VERIFIED',
      icon: CheckCircle2,
      tone: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'Pending Applications',
      value: stats.pendingApplications,
      href: '/admin/verifications?status=SUBMITTED',
      icon: Clock,
      tone: 'text-sky-700 bg-sky-50',
    },
    {
      label: 'Applications Under Review',
      value: stats.underReviewApplications,
      href: '/admin/verifications?status=UNDER_REVIEW',
      icon: FileSearch,
      tone: 'text-[#0f4c81] bg-sky-50',
    },
    {
      label: 'More Info Required',
      value: stats.moreInfoApplications,
      href: '/admin/verifications?status=MORE_INFO_REQUIRED',
      icon: AlertTriangle,
      tone: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Rejected Applications',
      value: stats.rejectedApplications,
      href: '/admin/verifications?status=REJECTED',
      icon: AlertCircle,
      tone: 'text-red-700 bg-red-50',
    },
    {
      label: 'Total Pending Approvals',
      value: stats.totalPendingApprovals,
      href: '/admin/products/review',
      icon: ClipboardCheck,
      tone: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Pending New Listings',
      value: stats.pendingNewListings,
      href: '/admin/products/review?type=NEW_LISTING',
      icon: Clock,
      tone: 'text-sky-700 bg-sky-50',
    },
    {
      label: 'Pending Revisions',
      value: stats.pendingRevisions,
      href: '/admin/products/review?type=REVISION',
      icon: GitPullRequest,
      tone: 'text-[#0f4c81] bg-sky-50',
    },
    {
      label: 'Total Listings',
      value: stats.totalListings,
      href: '/admin/products',
      icon: Package,
      tone: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Approved Listings',
      value: stats.approvedListings,
      href: '/admin/products?status=APPROVED',
      icon: PackageCheck,
      tone: 'text-emerald-700 bg-emerald-50',
    },
    {
      label: 'Rejected Listings',
      value: stats.rejectedListings,
      href: '/admin/products?status=REJECTED',
      icon: PackageX,
      tone: 'text-red-700 bg-red-50',
    },
    {
      label: 'Removed Listings',
      value: stats.removedListings,
      href: '/admin/products?status=REMOVED',
      icon: Trash2,
      tone: 'text-red-700 bg-red-50',
    },
    {
      label: 'Categories',
      value: stats.totalCategories,
      href: '/admin/categories',
      icon: FolderTree,
      tone: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Open Reports',
      value: stats.openReports,
      href: '/admin/reports?status=OPEN',
      icon: Flag,
      tone: 'text-amber-700 bg-amber-50',
    },
    {
      label: 'Reports Under Review',
      value: stats.reviewingReports,
      href: '/admin/reports?status=REVIEWING',
      icon: FileSearch,
      tone: 'text-[#0f4c81] bg-sky-50',
    },
    {
      label: 'Reported Users',
      value: stats.reportedUsersCount,
      href: '/admin/reports?targetType=USER',
      icon: UserX,
      tone: 'text-red-700 bg-red-50',
    },
    {
      label: 'Reported Listings',
      value: stats.reportedListingsCount,
      href: '/admin/reports?targetType=LISTING',
      icon: ShieldAlert,
      tone: 'text-red-700 bg-red-50',
    },
  ] as const

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">
          Live operational counts from SQLite. Select any card to jump to the filtered queue.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <Link key={card.label} href={card.href} className="group block no-underline">
              <Card className="transition-colors group-hover:border-[#0f4c81]">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b-0 pb-2">
                  <CardTitle className="text-sm font-medium text-slate-600">
                    {card.label}
                  </CardTitle>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.tone}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-3xl font-bold tracking-tight text-slate-900">{card.value}</p>
                  <p className="mt-1 text-xs font-medium text-[#0f4c81] group-hover:underline">
                    View list →
                  </p>
                </CardContent>
              </Card>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
