'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, ConfirmDialog, useToast } from '@/components/ui'
import { postJson } from '@/lib/api-client'

export function StatusActions() {
  const router = useRouter()
  const { notify } = useToast()
  const [confirmAllOpen, setConfirmAllOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleLogout(all: boolean) {
    setLoading(true)
    const res = await postJson('/api/auth/logout', { all })
    setLoading(false)
    setConfirmAllOpen(false)

    if (!res.ok) {
      notify({ title: 'Could not sign out', description: res.message, variant: 'error' })
      return
    }
    notify({
      title: all ? 'All sessions revoked' : 'Signed out',
      variant: 'info',
    })
    router.push('/auth/login')
    router.refresh()
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => handleLogout(false)} loading={loading}>
        Sign out
      </Button>
      <Button variant="danger" onClick={() => setConfirmAllOpen(true)} disabled={loading}>
        Sign out all sessions
      </Button>

      <ConfirmDialog
        open={confirmAllOpen}
        onClose={() => setConfirmAllOpen(false)}
        onConfirm={() => handleLogout(true)}
        title="Sign out from all sessions?"
        description="This immediately revokes every active session token for your account across all browsers."
        confirmLabel="Revoke all sessions"
        destructive
        loading={loading}
      />
    </div>
  )
}
