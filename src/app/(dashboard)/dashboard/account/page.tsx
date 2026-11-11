import { StatusActions } from '@/app/auth/status/StatusActions'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, StatusBadge } from '@/components/ui'
import { getCurrentActor, getCurrentUserSelf, listUserPasskeys } from '@/server/services'

export const dynamic = 'force-dynamic'

export default async function DashboardAccountPage() {
  const actor = await getCurrentActor()
  const [user, passkeys] = await Promise.all([
    getCurrentUserSelf(),
    listUserPasskeys(actor),
  ])

  if (!user) return null

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Account Settings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your session security and inspect registered device passkeys.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>{user.displayName}</CardTitle>
              <CardDescription>{user.email} · {user.phone}</CardDescription>
            </div>
            <StatusBadge status={user.accountStatus} />
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Full Name</p>
              <p className="font-medium text-slate-900">{user.fullName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">City</p>
              <p className="font-medium text-slate-900">{user.city ?? 'Not set yet'}</p>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <StatusActions />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Registered Passkeys (WebAuthn)</CardTitle>
          <CardDescription>
            Device-local user verification credentials. SecureMarket never receives raw biometrics.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {passkeys.length === 0 ? (
            <p className="text-sm text-slate-600">No passkeys registered yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {passkeys.map((pk) => (
                <li key={pk.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{pk.deviceLabel}</p>
                    <p className="text-xs text-slate-500">
                      Registered {new Date(pk.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant="success">Active</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
