'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle } from 'lucide-react'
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

export function ProductModerationClient({
  listingId,
  title,
  status,
  canRestore,
  restoreBlockedReason,
}: {
  listingId: number
  title: string
  status: string
  canRestore: boolean
  restoreBlockedReason: string | null
}) {
  const router = useRouter()
  const { notify } = useToast()

  const [removeReason, setRemoveReason] = useState('')
  const [restoreNote, setRestoreNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [confirmMode, setConfirmMode] = useState<'REMOVE' | 'RESTORE' | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleRemove() {
    setSubmitting(true)
    setError(null)
    setFieldErrors({})

    const res = await postJson(`/api/admin/products/${listingId}/remove`, {
      reason: removeReason.trim(),
    })

    setSubmitting(false)
    if (!res.ok) {
      setError(res.message ?? 'Could not remove listing.')
      setFieldErrors(res.fieldErrors ?? {})
      setConfirmMode(null)
      notify({ title: 'Could not remove listing', description: res.message, variant: 'error' })
      return
    }

    setConfirmMode(null)
    setRemoveReason('')
    notify({ title: 'Listing removed from public visibility', variant: 'success' })
    router.refresh()
  }

  async function handleRestore() {
    setSubmitting(true)
    setError(null)
    setFieldErrors({})

    const res = await postJson(`/api/admin/products/${listingId}/restore`, {
      note: restoreNote.trim(),
    })

    setSubmitting(false)
    if (!res.ok) {
      setError(res.message ?? 'Could not restore listing.')
      setConfirmMode(null)
      notify({ title: 'Could not restore listing', description: res.message, variant: 'error' })
      return
    }

    setConfirmMode(null)
    setRestoreNote('')
    notify({ title: 'Listing restored to APPROVED', variant: 'success' })
    router.refresh()
  }

  if (status !== 'APPROVED' && status !== 'REMOVED') {
    return null
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Listing Moderation</CardTitle>
        <CardDescription>
          {status === 'APPROVED'
            ? 'Removing an approved listing immediately hides it and revokes public photo access.'
            : 'Restore a removed listing back to APPROVED only when seller verification, active category, and listing requirements remain valid.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
          >
            {error}
          </div>
        ) : null}

        {status === 'APPROVED' ? (
          <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-4">
            <Label htmlFor="removeListingReason" required>
              Removal Reason (recorded in decision history & emailed to seller)
            </Label>
            <Textarea
              id="removeListingReason"
              rows={3}
              value={removeReason}
              onChange={(e) => setRemoveReason(e.target.value)}
              placeholder="Explain why this listing is being removed from the marketplace..."
            />
            <FieldError message={fieldErrors.reason?.[0]} />
            <Button
              type="button"
              variant="danger"
              disabled={submitting || removeReason.trim().length < 5}
              onClick={() => setConfirmMode('REMOVE')}
            >
              Remove Listing
            </Button>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            {!canRestore && restoreBlockedReason ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Restoration Prerequisites Not Met</p>
                  <p className="mt-0.5">{restoreBlockedReason}</p>
                </div>
              </div>
            ) : null}

            <div>
              <Label htmlFor="restoreListingNote">Restoration Note (optional)</Label>
              <Textarea
                id="restoreListingNote"
                rows={2}
                className="mt-1"
                value={restoreNote}
                onChange={(e) => setRestoreNote(e.target.value)}
                placeholder="Optional note recorded in listing decision history..."
              />
            </div>

            <Button
              type="button"
              variant="primary"
              disabled={submitting || !canRestore}
              onClick={() => setConfirmMode('RESTORE')}
            >
              Restore Listing to Approved
            </Button>
          </div>
        )}

        <ConfirmDialog
          open={confirmMode === 'REMOVE'}
          onClose={() => setConfirmMode(null)}
          title="Remove listing from marketplace?"
          description={`"${title}" will be marked REMOVED immediately, its public listing photos will return 404 to anonymous visitors, and the seller will be notified.`}
          confirmLabel="Confirm Remove"
          destructive
          loading={submitting}
          onConfirm={handleRemove}
        />

        <ConfirmDialog
          open={confirmMode === 'RESTORE'}
          onClose={() => setConfirmMode(null)}
          title="Restore listing to APPROVED?"
          description={`"${title}" will return to APPROVED status immediately.`}
          confirmLabel="Confirm Restore"
          loading={submitting}
          onConfirm={handleRestore}
        />
      </CardContent>
    </Card>
  )
}
