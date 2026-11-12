import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AdminShell } from '@/components/admin/AdminShell'
import { getAdminOpenReportsCount, getCurrentActor } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.kind !== 'admin' || actor.accountStatus === 'SUSPENDED') {
    notFound()
  }

  const openReportsCount = await getAdminOpenReportsCount(actor).catch(() => 0)

  return (
    <AdminShell
      adminName={actor.displayName}
      adminEmail={actor.email}
      openReportsCount={openReportsCount}
    >
      {children}
    </AdminShell>
  )
}
