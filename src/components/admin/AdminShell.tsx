'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  ClipboardCheck,
  FileCheck2,
  Flag,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Package,
  Shield,
  Users,
} from 'lucide-react'
import { useToast } from '@/components/ui'
import { cn } from '@/lib/cn'

const ADMIN_NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/verifications', label: 'Verification review', icon: FileCheck2 },
  { href: '/admin/products/review', label: 'Product review', icon: ClipboardCheck },
  { href: '/admin/products', label: 'Product management', icon: Package },
  { href: '/admin/categories', label: 'Category management', icon: FolderTree },
  { href: '/admin/users', label: 'User management', icon: Users },
  { href: '/admin/reports', label: 'Reports', icon: Flag },
] as const

export function AdminShell({
  adminName,
  adminEmail,
  openReportsCount = 0,
  children,
}: {
  adminName: string
  adminEmail: string
  openReportsCount?: number
  children: ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { notify } = useToast()
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ all: false }),
      })
      notify({ title: 'Signed out', variant: 'info' })
      router.push('/auth/login')
      router.refresh()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="mx-auto max-w-[90rem] px-4 py-7 sm:px-6 lg:py-10">
      <div className="grid gap-6 lg:grid-cols-[250px_1fr]">
        <aside className="flex flex-col justify-between rounded-2xl bg-[#0b1220] p-4 text-slate-100 shadow-xl shadow-slate-950/10 lg:min-h-[calc(100vh-12rem)]">
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/15 text-blue-300">
                  <Shield className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold tracking-tight text-white">Admin Portal</p>
                  <p className="text-[11px] text-slate-500">Operations workspace</p>
                </div>
              </div>
              <span className="inline-flex items-center rounded-full border border-sky-700 bg-sky-950 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-sky-200">
                ADMIN
              </span>
            </div>

            <nav aria-label="Admin navigation" className="flex gap-1 overflow-x-auto lg:flex-col">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon
                const active =
                  item.href === '/admin'
                    ? pathname === '/admin'
                    : item.href === '/admin/products'
                      ? pathname === '/admin/products' ||
                        (pathname.startsWith('/admin/products/') &&
                          !pathname.startsWith('/admin/products/review'))
                      : pathname.startsWith(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                      active
                        ? 'bg-sky-700 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white',
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {item.label}
                    </span>
                    {item.href === '/admin/reports' && openReportsCount > 0 ? (
                      <span
                        className={cn(
                          'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold',
                          active ? 'bg-white text-sky-700' : 'bg-amber-400 text-slate-950',
                        )}
                      >
                        {openReportsCount > 99 ? '99+' : openReportsCount}
                      </span>
                    ) : null}
                  </Link>
                )
              })}
            </nav>
          </div>

          <div className="mt-6 border-t border-slate-800 pt-4">
            <p className="truncate text-sm font-semibold text-white">{adminName}</p>
            <p className="truncate text-xs text-slate-400">{adminEmail}</p>
            <button
              type="button"
              disabled={loggingOut}
              onClick={handleLogout}
              className="mt-3 inline-flex h-8 w-full cursor-pointer items-center justify-start gap-2 rounded-lg px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {loggingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </aside>

        <div className="min-w-0 space-y-6">{children}</div>
      </div>
    </div>
  )
}
