import { AccountSecurityClient } from '@/components/dashboard/AccountSecurityClient'
import { getSessionTokenFromNextCookies } from '@/server/security/cookies'
import {
  getCurrentActor,
  getCurrentUserSelf,
  listOwnSessions,
  listUserPasskeys,
} from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardAccountPage() {
  const [actor, rawToken] = await Promise.all([
    getCurrentActor(),
    getSessionTokenFromNextCookies(),
  ])

  const [user, sessions, passkeys] = await Promise.all([
    getCurrentUserSelf(),
    listOwnSessions(actor, rawToken),
    listUserPasskeys(actor),
  ])

  if (!user) return null

  return (
    <AccountSecurityClient
      user={user}
      initialSessions={sessions}
      initialPasskeys={passkeys}
    />
  )
}
