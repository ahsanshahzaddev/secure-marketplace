'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Package, ShieldCheck, UserCheck, UserCog } from 'lucide-react'
import { StatusBadge } from '@/components/ui'
import { cn } from '@/lib/cn'
import type { VerificationOverviewDto } from '@/server/services/verification'

const BASE_NAV_ITEMS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/verification', label: 'Verification', icon: ShieldCheck },
  { href: '/dashboard/account', label: 'Account', icon: UserCog },
] as const

export function computeVerificationProgress(overview: VerificationOverviewDto): {
  completed: number
  total: number
  percent: number
} {
  const checks = [
    overview.emailVerified,
    overview.phoneVerified,
    Boolean(overview.latestApplication?.cnicNumber) || overview.accountStatus === 'VERIFIED',
    Boolean(overview.activeFiles.cnicFront && overview.activeFiles.cnicBack) ||
      overview.accountStatus === 'VERIFIED',
    Boolean(overview.activeFiles.selfie) || overview.accountStatus === 'VERIFIED',
    overview.passkeys.length > 0,
    overview.accountStatus === 'UNDER_REVIEW' || overview.accountStatus === 'VERIFIED',
  ]
  const completed = checks.filter(Boolean).length
  const total = checks.length
  return { completed, total, percent: Math.round((completed / total) * 100) }
}

export function DashboardShell({
  overview,
  children,
}: {
  overview: VerificationOverviewDto
  children: ReactNode
}) {
  const pathname = usePathname()
  const progress = computeVerificationProgress(overview)

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="truncate text-sm font-semibold text-slate-900">{overview.displayName}</p>
            <p className="truncate text-xs text-slate-500">{overview.fullName}</p>
            <div className="mt-2.5">
              <StatusBadge status={overview.accountStatus} />
            </div>

            <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Verification progress</span>
                <span className="font-semibold text-slate-900">{progress.percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#0f4c81] transition-all"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500">
                {progress.completed} of {progress.total} milestones complete
              </p>
            </div>
          </div>

          <nav
            aria-label="Dashboard navigation"
            className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs lg:flex-col"
          >
            {(() => {
              const items =
                overview.accountStatus === 'VERIFIED'
                  ? [
                      BASE_NAV_ITEMS[0],
                      { href: '/dashboard/listings', label: 'My Listings', icon: Package },
                      { href: '/dashboard/profile', label: 'Profile', icon: UserCheck },
                      BASE_NAV_ITEMS[1],
                      BASE_NAV_ITEMS[2],
                    ]
                  : [...BASE_NAV_ITEMS]
              return items.map((item) => {
                const Icon = item.icon
                const active =
                  item.href === '/dashboard'
                    ? pathname === '/dashboard'
                    : pathname.startsWith(item.href)

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                      active
                        ? 'bg-[#0f4c81] text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                )
              })
            })()}
          </nav>
        </aside>

        <div className="min-w-0 space-y-6">{children}</div>
      </div>
    </div>
  )
}
