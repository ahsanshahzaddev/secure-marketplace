'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { KeyRound, Laptop, LogOut, ShieldCheck, Trash2 } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  FieldError,
  Input,
  Label,
  StatusBadge,
  useToast,
} from '@/components/ui'
import { deleteJson, postJson } from '@/lib/api-client'
import { formatShortDate } from '@/lib/format'
import type { UserSessionDto } from '@/server/services/account'
import type { UserSelfDto } from '@/server/services/dto'
import type { WebAuthnCredentialDto } from '@/server/services/webauthn'

export function AccountSecurityClient({
  user,
  initialSessions,
  initialPasskeys,
}: {
  user: UserSelfDto
  initialSessions: UserSessionDto[]
  initialPasskeys: WebAuthnCredentialDto[]
}) {
  const router = useRouter()
  const { notify } = useToast()

  const [sessions, setSessions] = useState<UserSessionDto[]>(initialSessions)
  const [passkeys, setPasskeys] = useState<WebAuthnCredentialDto[]>(initialPasskeys)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [pwError, setPwError] = useState<string | null>(null)
  const [pwFieldErrors, setPwFieldErrors] = useState<Record<string, string[]>>({})

  const [confirmSessionId, setConfirmSessionId] = useState<number | null>(null)
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false)
  const [confirmPasskeyId, setConfirmPasskeyId] = useState<number | null>(null)
  const [actionBusy, setActionBusy] = useState(false)

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault()
    setPwError(null)
    setPwFieldErrors({})

    if (newPassword !== confirmPassword) {
      setPwFieldErrors({ confirmPassword: ['Passwords do not match'] })
      return
    }

    setPwSaving(true)
    const res = await postJson<{ ok: true; revokedOtherSessions: number }>(
      '/api/account/password',
      {
        currentPassword,
        newPassword,
        confirmPassword,
      },
    )
    setPwSaving(false)

    if (!res.ok) {
      setPwError(res.message ?? 'Could not change password.')
      setPwFieldErrors(res.fieldErrors ?? {})
      notify({
        title: 'Password change failed',
        description: res.message ?? 'Check your current password and try again.',
        variant: 'error',
      })
      return
    }

    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setSessions((prev) => prev.filter((s) => s.isCurrent))

    const revoked = res.data?.revokedOtherSessions ?? 0
    notify({
      title: 'Password updated',
      description:
        revoked > 0
          ? `Signed out ${revoked} other ${revoked === 1 ? 'session' : 'sessions'}. Current session stays active.`
          : 'Your password has been updated cleanly.',
      variant: 'success',
    })
    router.refresh()
  }

  const handleRevokeSession = async () => {
    if (!confirmSessionId) return
    setActionBusy(true)
    const res = await deleteJson<{ ok: true; revokedId: number; revokedCurrentSession: boolean }>(
      `/api/account/sessions/${confirmSessionId}`,
    )
    setActionBusy(false)
    const targetId = confirmSessionId
    setConfirmSessionId(null)

    if (!res.ok) {
      notify({
        title: 'Could not revoke session',
        description: res.message ?? 'Please try again.',
        variant: 'error',
      })
      return
    }

    if (res.data?.revokedCurrentSession) {
      router.push('/auth/login')
      router.refresh()
      return
    }

    setSessions((prev) => prev.filter((s) => s.id !== targetId))
    notify({ title: 'Session revoked', variant: 'success' })
    router.refresh()
  }

  const handleSignOutAll = async () => {
    setActionBusy(true)
    const res = await postJson<{ redirectTo?: string }>('/api/auth/logout', { all: true })
    setActionBusy(false)
    setConfirmSignOutAll(false)

    if (!res.ok) {
      notify({
        title: 'Sign out failed',
        description: res.message ?? 'Please try again.',
        variant: 'error',
      })
      return
    }

    router.push(res.data?.redirectTo ?? '/auth/login')
    router.refresh()
  }

  const handleDeletePasskey = async () => {
    if (!confirmPasskeyId) return
    setActionBusy(true)
    const res = await deleteJson<{ ok: true; deletedId: number }>(
      `/api/account/passkeys/${confirmPasskeyId}`,
    )
    setActionBusy(false)
    const targetId = confirmPasskeyId
    setConfirmPasskeyId(null)

    if (!res.ok) {
      notify({
        title: 'Could not remove passkey',
        description: res.message ?? 'Please try again.',
        variant: 'error',
      })
      return
    }

    setPasskeys((prev) => prev.filter((pk) => pk.id !== targetId))
    notify({ title: 'Passkey removed', variant: 'success' })
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Account & Security</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update your password, inspect active login sessions, and manage WebAuthn passkeys.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{user.displayName}</CardTitle>
              <CardDescription>
                {user.email} · {user.phone}
              </CardDescription>
            </div>
            <StatusBadge status={user.accountStatus} />
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="space-y-0.5">
            <p className="text-xs text-slate-500">Legal Identity Name</p>
            <p className="font-medium text-slate-900">{user.fullName}</p>
          </div>
          {user.accountStatus === 'VERIFIED' ? (
            <Link
              href="/dashboard/profile"
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              Edit public profile
            </Link>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
            Change Password
          </CardTitle>
          <CardDescription>
            Passwords use Argon2id hashing (12–128 characters). Updating your password keeps your
            current session active and revokes all other sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="max-w-md space-y-4">
            {pwError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
              >
                {pwError}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="account-current-password" required>
                Current Password
              </Label>
              <Input
                id="account-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                hasError={Boolean(pwFieldErrors.currentPassword)}
              />
              <FieldError message={pwFieldErrors.currentPassword?.[0]} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account-new-password" required>
                New Password
              </Label>
              <Input
                id="account-new-password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                hasError={Boolean(pwFieldErrors.newPassword)}
              />
              <p className="text-xs text-slate-500">Minimum 12 characters.</p>
              <FieldError message={pwFieldErrors.newPassword?.[0]} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="account-confirm-password" required>
                Confirm New Password
              </Label>
              <Input
                id="account-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                hasError={Boolean(pwFieldErrors.confirmPassword)}
              />
              <FieldError message={pwFieldErrors.confirmPassword?.[0]} />
            </div>

            <Button type="submit" variant="primary" size="md" loading={pwSaving}>
              Update password
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Laptop className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
                Active Sessions ({sessions.length})
              </CardTitle>
              <CardDescription>
                Database-backed login sessions. Raw session tokens are never stored or exposed.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setConfirmSignOutAll(true)}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign out everywhere
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-sm text-slate-600">No active sessions found.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-col gap-3 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-slate-900">
                        {session.userAgent || 'Authenticated session'}
                      </p>
                      {session.isCurrent ? <Badge variant="info">Current session</Badge> : null}
                    </div>
                    <p className="text-xs text-slate-500">
                      {session.ip ? `IP ${session.ip} · ` : ''}
                      Started {formatShortDate(session.createdAt)} · Expires{' '}
                      {formatShortDate(session.expiresAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmSessionId(session.id)}
                  >
                    {session.isCurrent ? 'Sign out' : 'Revoke'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Registered Passkeys (WebAuthn)
          </CardTitle>
          <CardDescription>
            Device-local user verification credentials. At least one usable authentication method
            (your password or another passkey) must remain active on your account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {passkeys.length === 0 ? (
            <p className="text-sm text-slate-600">
              No passkeys registered yet. Register a device passkey from{' '}
              <Link href="/dashboard/verification" className="font-medium text-[#0f4c81] underline">
                Verification settings
              </Link>
              .
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {passkeys.map((pk) => (
                <li
                  key={pk.id}
                  className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-slate-900">{pk.deviceLabel}</p>
                    <p className="text-xs text-slate-500">
                      Registered {formatShortDate(pk.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="success">Active</Badge>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConfirmPasskeyId(pk.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmSessionId !== null}
        onClose={() => setConfirmSessionId(null)}
        onConfirm={handleRevokeSession}
        title="Revoke login session?"
        description="That device will immediately lose access and must sign in again."
        confirmLabel="Revoke session"
        destructive
        loading={actionBusy}
      />

      <ConfirmDialog
        open={confirmSignOutAll}
        onClose={() => setConfirmSignOutAll(false)}
        onConfirm={handleSignOutAll}
        title="Sign out of all active sessions?"
        description="Every active browser and device session for this account, including your current session, will be revoked immediately."
        confirmLabel="Sign out everywhere"
        destructive
        loading={actionBusy}
      />

      <ConfirmDialog
        open={confirmPasskeyId !== null}
        onClose={() => setConfirmPasskeyId(null)}
        onConfirm={handleDeletePasskey}
        title="Remove registered passkey?"
        description="This device passkey will no longer be linked to your account."
        confirmLabel="Remove passkey"
        destructive
        loading={actionBusy}
      />
    </div>
  )
}
