'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, LogOut, Shield, User as UserIcon } from 'lucide-react'
import { Button, StatusBadge, useToast } from '@/components/ui'
import type { AccountStatus, UserRole } from '@/server/services/actor'

export interface HeaderActorSummary {
  displayName: string
  role: UserRole
  accountStatus: AccountStatus
}

export function AccountMenu({ actor }: { actor: HeaderActorSummary }) {
  const router = useRouter()
  const { notify } = useToast()
  const [open, setOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout(all = false) {
    setLoggingOut(true)
    try {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ all }),
      })
      if (!res.ok) {
        notify({ title: 'Sign out failed', variant: 'error' })
        return
      }
      setOpen(false)
      notify({
        title: all ? 'Signed out from all sessions' : 'Signed out',
        variant: 'info',
      })
      router.push('/auth/login')
      router.refresh()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
      >
        <UserIcon className="h-4 w-4 text-slate-600" aria-hidden="true" />
        <span className="max-w-32 truncate">{actor.displayName}</span>
        <StatusBadge status={actor.accountStatus} className="hidden sm:inline-flex" />
        <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
        >
          <div className="border-b border-slate-100 px-3 py-2">
            <p className="truncate text-sm font-semibold text-slate-900">{actor.displayName}</p>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge status={actor.accountStatus} />
              {actor.role === 'ADMIN' ? (
                <span className="text-xs font-medium text-[#0f4c81]">Admin</span>
              ) : null}
            </div>
          </div>

          <div className="mt-1 flex flex-col gap-0.5">
            <Link
              href="/auth/status"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
            >
              Account Status
            </Link>
            {actor.accountStatus !== 'SUSPENDED' ? (
              <>
                <Link
                  href="/dashboard"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  Dashboard
                </Link>
                {actor.accountStatus !== 'VERIFIED' ? (
                  <Link
                    href="/dashboard/verification"
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                  >
                    Identity Verification
                  </Link>
                ) : null}
              </>
            ) : null}
            {actor.role === 'ADMIN' ? (
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[#0f4c81] hover:bg-slate-100"
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                Admin Portal
              </Link>
            ) : null}
          </div>

          <div className="mt-2 border-t border-slate-100 pt-2">
            <Button
              variant="ghost"
              size="sm"
              loading={loggingOut}
              onClick={() => handleLogout(false)}
              className="w-full justify-start text-red-700 hover:bg-red-50 hover:text-red-800"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
