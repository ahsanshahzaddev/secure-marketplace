import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { getCurrentActor } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.accountStatus === 'SUSPENDED') {
    redirect('/auth/status?suspended=1')
  }
  if (actor.kind !== 'admin' && actor.accountStatus !== 'VERIFIED') {
    redirect('/auth/status')
  }

  return <>{children}</>
}
