import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { RealtimeMessagesProvider } from '@/components/dashboard/RealtimeMessagesProvider'
import { getCurrentActor, getUnreadMessageCount, getVerificationOverview } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const actor = await getCurrentActor()
  if (actor.kind === 'anonymous') {
    redirect('/auth/login')
  }
  if (actor.accountStatus === 'SUSPENDED') {
    redirect('/auth/status?suspended=1')
  }

  const [overview, unread] = await Promise.all([
    getVerificationOverview(actor),
    getUnreadMessageCount(actor).catch(() => ({ unreadCount: 0 })),
  ])

  const realtimeEnabled = actor.accountStatus === 'VERIFIED' || unread.unreadCount > 0

  return (
    <RealtimeMessagesProvider enabled={realtimeEnabled} initialUnreadCount={unread.unreadCount}>
      <DashboardShell overview={overview}>{children}</DashboardShell>
    </RealtimeMessagesProvider>
  )
}
