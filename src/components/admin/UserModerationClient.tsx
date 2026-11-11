'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  FieldError,
  Label,
  Textarea,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import type { AccountStatus, UserRole } from '@/server/services/actor'

export function UserModerationClient({
  targetUserId,
  targetRole,
  targetStatus,
  currentAdminId,
}: {
  targetUserId: number
  targetRole: UserRole
  targetStatus: AccountStatus
  currentAdminId: number
}) {
  const router = useRouter()
  const { notify } = useToast()
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [confirmMode, setConfirmMode] = useState<null | 'SUSPEND' | 'REACTIVATE'>(null)
  const [loading, setLoading] = useState(false)

  const isSelf = targetUserId === currentAdminId
  const isTargetAdmin = targetRole === 'ADMIN'

  if (isSelf || isTargetAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Account Moderation</CardTitle>
          <CardDescription>
            {isSelf
              ? 'You cannot suspend your own administrator account.'
              : 'Administrator accounts cannot be suspended or role-modified from the UI.'}
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  async function handleSuspend() {
    setLoading(true)
    const res = await postJson(`/api/admin/users/${targetUserId}/suspend`, {
      reason: reason.trim(),
    })
    setLoading(false)
    setConfirmMode(null)

    if (!res.ok) {
      notify({
        title: 'Suspension failed',
        description: res.message ?? 'Could not suspend user.',
        variant: 'error',
      })
      return
    }

    notify({
      title: 'User suspended',
      description: 'All active sessions have been revoked.',
      variant: 'success',
    })
    setReason('')
    router.refresh()
  }

  async function handleReactivate() {
    setLoading(true)
    const res = await postJson(`/api/admin/users/${targetUserId}/reactivate`, {})
    setLoading(false)
    setConfirmMode(null)

    if (!res.ok) {
      notify({
        title: 'Reactivation failed',
        description: res.message ?? 'Could not reactivate user.',
        variant: 'error',
      })
      return
    }

    notify({
      title: 'User reactivated',
      description: 'Previous appropriate account status restored.',
      variant: 'success',
    })
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Account Moderation</CardTitle>
        <CardDescription>
          Suspending a user immediately revokes all active sessions. Reactivation restores VERIFIED
          only if the user was previously verified.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {targetStatus === 'SUSPENDED' ? (
          <Button variant="primary" onClick={() => setConfirmMode('REACTIVATE')} disabled={loading}>
            Reactivate User Account
          </Button>
        ) : (
          <div className="space-y-3">
            <div>
              <Label htmlFor="suspensionReason" required>
                Suspension reason
              </Label>
              <Textarea
                id="suspensionReason"
                rows={3}
                className="mt-1"
                placeholder="Explain why this account is being suspended..."
                value={reason}
                hasError={Boolean(reasonError)}
                onChange={(e) => {
                  setReason(e.target.value)
                  setReasonError(null)
                }}
              />
              <FieldError message={reasonError} />
            </div>
            <Button
              variant="danger"
              disabled={loading}
              onClick={() => {
                if (reason.trim().length < 5) {
                  setReasonError('Enter a suspension reason (at least 5 characters).')
                  return
                }
                setConfirmMode('SUSPEND')
              }}
            >
              Suspend User
            </Button>
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmMode === 'SUSPEND'}
        onClose={() => setConfirmMode(null)}
        onConfirm={handleSuspend}
        title="Suspend user account?"
        description="This immediately sets the account to SUSPENDED and revokes all active sessions."
        confirmLabel="Suspend User"
        destructive
        loading={loading}
      />

      <ConfirmDialog
        open={confirmMode === 'REACTIVATE'}
        onClose={() => setConfirmMode(null)}
        onConfirm={handleReactivate}
        title="Reactivate user account?"
        description="This restores VERIFIED if previously verified, or their prior verification status otherwise."
        confirmLabel="Reactivate User"
        loading={loading}
      />
    </Card>
  )
}
