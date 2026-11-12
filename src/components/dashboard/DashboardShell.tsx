'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Flag,
  LayoutDashboard,
  MessageSquare,
  Package,
  ShieldCheck,
  UserCheck,
  UserCog,
} from 'lucide-react'
import { useRealtimeMessages } from '@/components/dashboard/RealtimeMessagesProvider'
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
  const { unreadCount } = useRealtimeMessages()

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
              const items: Array<{
                href: string
                label: string
                icon: typeof LayoutDashboard
                badge?: number
              }> =
                overview.accountStatus === 'VERIFIED'
                  ? [
                      BASE_NAV_ITEMS[0],
                      {
                        href: '/dashboard/messages',
                        label: 'Messages',
                        icon: MessageSquare,
                        badge: unreadCount,
                      },
                      { href: '/dashboard/listings', label: 'My Listings', icon: Package },
                      { href: '/dashboard/reports', label: 'Reports', icon: Flag },
                      { href: '/dashboard/profile', label: 'Profile', icon: UserCheck },
                      BASE_NAV_ITEMS[1],
                      BASE_NAV_ITEMS[2],
                    ]
                  : [
                      BASE_NAV_ITEMS[0],
                      ...(unreadCount > 0
                        ? [
                            {
                              href: '/dashboard/messages',
                              label: 'Messages',
                              icon: MessageSquare,
                              badge: unreadCount,
                            },
                          ]
                        : []),
                      BASE_NAV_ITEMS[1],
                      BASE_NAV_ITEMS[2],
                    ]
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
                      'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                      active
                        ? 'bg-[#0f4c81] text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {item.label}
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span
                        className={cn(
                          'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold',
                          active ? 'bg-white text-[#0f4c81]' : 'bg-[#0f4c81] text-white',
                        )}
                      >
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    ) : null}
                  </Link>
                )
              })
            })()}
          </nav>
        </aside>

        <div className="min-w-0 space-y-6">
          {overview.accountStatus === 'VERIFIED' || unreadCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-900">Member workspace</span>
                <span className="text-slate-300">•</span>
                <span>All trades arranged directly between verified accounts</span>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard/messages"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#0f4c81]" aria-hidden="true" />
                  Inbox
                  {unreadCount > 0 ? (
                    <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-[#0f4c81] px-1.5 text-[10px] font-bold text-white">
                      {unreadCount} unread
                    </span>
                  ) : null}
                </Link>
                {overview.accountStatus === 'VERIFIED' ? (
                  <Link
                    href="/dashboard/reports"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <Flag className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Reports
                  </Link>
                ) : null}
              </div>
            </div>
          ) : null}
          {children}
        </div>
      </div>
    </div>
  )
}
