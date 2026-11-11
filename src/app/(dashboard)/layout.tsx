import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { getCurrentActor, getVerificationOverview } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.accountStatus === 'SUSPENDED') {
    redirect('/auth/status?suspended=1')
  }

  const overview = await getVerificationOverview(actor)
  return <DashboardShell overview={overview}>{children}</DashboardShell>
}
