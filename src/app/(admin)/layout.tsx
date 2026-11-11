import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { AdminShell } from '@/components/admin/AdminShell'
import { getCurrentActor } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.kind !== 'admin' || actor.accountStatus === 'SUSPENDED') {
    notFound()
  }

  return (
    <AdminShell adminName={actor.displayName} adminEmail={actor.email}>
      {children}
    </AdminShell>
  )
}
