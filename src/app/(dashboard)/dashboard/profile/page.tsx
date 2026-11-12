import { redirect } from 'next/navigation'
import { ProfileEditorClient } from '@/components/dashboard/ProfileEditorClient'
import { getCurrentUserSelf } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardProfilePage() {
  const user = await getCurrentUserSelf()
  if (!user) {
    redirect('/auth/login')
  }
  if (user.accountStatus !== 'VERIFIED') {
    redirect('/dashboard/verification')
  }

  return <ProfileEditorClient initialProfile={user} />
}
