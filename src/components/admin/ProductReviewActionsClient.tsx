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

type PendingAction = 'APPROVE' | 'REJECT' | 'REQUEST_MORE_INFO' | null

export function ProductReviewActionsClient({
  kind,
  targetId,
  status,
  targetLabel,
}: {
  kind: 'listing' | 'revision'
  targetId: number
  status: string
  targetLabel: string
}) {
  const router = useRouter()
  const { notify } = useToast()

  const [reason, setReason] = useState('')
  const [infoMessage, setInfoMessage] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})
  const [confirmAction, setConfirmAction] = useState<PendingAction>(null)
  const [submitting, setSubmitting] = useState(false)

  const endpoint =
    kind === 'listing'
      ? `/api/admin/products/review/listing/${targetId}`
      : `/api/admin/products/review/revision/${targetId}`

  const isPending = status === 'PENDING'
  const isUnderReview = status === 'UNDER_REVIEW'

  async function executeReview(payload: Record<string, unknown>, successTitle: string) {
    setSubmitting(true)
    setFormError(null)
    setFieldErrors({})

    const res = await postJson(endpoint, {
      ...payload,
      expectedStatus: status,
    })

    setSubmitting(false)
    if (!res.ok) {
      setFormError(res.message ?? 'Action failed. Refresh to verify current status.')
      setFieldErrors(res.fieldErrors ?? {})
      setConfirmAction(null)
      notify({
        title: 'Could not update review status',
        description: res.message,
        variant: 'error',
      })
      return
    }

    setConfirmAction(null)
    setReason('')
    setInfoMessage('')
    notify({ title: successTitle, variant: 'success' })
    router.refresh()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Review Decision</CardTitle>
        <CardDescription>
          {isPending
            ? 'Start review before making a final moderation decision.'
            : isUnderReview
              ? `Currently under review (${targetLabel}). Final decisions require confirmation.`
              : `This ${kind} is in status ${status} and has no pending review actions.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
          >
            {formError}
          </div>
        ) : null}

        {isPending ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              loading={submitting}
              onClick={() => executeReview({ action: 'START_REVIEW' }, 'Review started')}
            >
              Start Review
            </Button>
            <span className="text-xs text-slate-600">
              Lock this {kind} under review to enable Approve, Reject, and Request More Info.
            </span>
          </div>
        ) : null}

        {isUnderReview ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div>
                <p className="text-sm font-semibold text-emerald-950">
                  {kind === 'revision'
                    ? 'Approve & Apply Revision'
                    : 'Approve Listing for Marketplace'}
                </p>
                <p className="text-xs text-emerald-900">
                  {kind === 'revision'
                    ? 'Atomically promotes proposed edits and files onto the live listing and notifies the seller.'
                    : 'Marks the listing APPROVED so it is eligible for public marketplace display.'}
                </p>
              </div>
              <Button
                variant="primary"
                onClick={() => setConfirmAction('APPROVE')}
                disabled={submitting}
              >
                Approve {kind === 'revision' ? 'Revision' : 'Listing'}
              </Button>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
                <Label htmlFor="reviewInfoMessage" required>
                  Request Additional Information
                </Label>
                <Textarea
                  id="reviewInfoMessage"
                  rows={3}
                  value={infoMessage}
                  onChange={(e) => setInfoMessage(e.target.value)}
                  placeholder="Describe the missing photos, serial details, or ownership receipt required..."
                />
                <FieldError message={fieldErrors.message?.[0]} />
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting || infoMessage.trim().length < 5}
                  onClick={() => setConfirmAction('REQUEST_MORE_INFO')}
                >
                  Request More Info
                </Button>
              </div>

              <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
                <Label htmlFor="reviewRejectReason" required>
                  Reject {kind === 'revision' ? 'Revision' : 'Listing'}
                </Label>
                <Textarea
                  id="reviewRejectReason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide a clear reason explaining why this submission was rejected..."
                />
                <FieldError message={fieldErrors.reason?.[0]} />
                <Button
                  type="button"
                  variant="danger"
                  disabled={submitting || reason.trim().length < 5}
                  onClick={() => setConfirmAction('REJECT')}
                >
                  Reject {kind === 'revision' ? 'Revision' : 'Listing'}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <ConfirmDialog
          open={confirmAction === 'APPROVE'}
          onClose={() => setConfirmAction(null)}
          title={kind === 'revision' ? 'Approve and apply revision?' : 'Approve product listing?'}
          description={
            kind === 'revision'
              ? `This will immediately overwrite the live listing "${targetLabel}" with the proposed revision and notify the seller.`
              : `This will approve "${targetLabel}" and make its photos accessible when the seller is VERIFIED.`
          }
          confirmLabel={kind === 'revision' ? 'Yes, Approve Revision' : 'Yes, Approve Listing'}
          loading={submitting}
          onConfirm={() =>
            executeReview(
              { action: 'APPROVE' },
              kind === 'revision' ? 'Revision approved and applied' : 'Listing approved',
            )
          }
        />

        <ConfirmDialog
          open={confirmAction === 'REQUEST_MORE_INFO'}
          onClose={() => setConfirmAction(null)}
          title="Request more information from seller?"
          description={
            kind === 'revision'
              ? `The revision will return to PENDING with your message while the live listing remains visible.`
              : `The listing will return to DRAFT with your message so the seller can update and resubmit.`
          }
          confirmLabel="Send Info Request"
          loading={submitting}
          onConfirm={() =>
            executeReview(
              { action: 'REQUEST_MORE_INFO', message: infoMessage.trim() },
              'Information request sent to seller',
            )
          }
        />

        <ConfirmDialog
          open={confirmAction === 'REJECT'}
          onClose={() => setConfirmAction(null)}
          title={kind === 'revision' ? 'Reject listing revision?' : 'Reject product listing?'}
          description={`Confirm rejecting "${targetLabel}" with the recorded reason. The seller will be notified by email.`}
          confirmLabel={kind === 'revision' ? 'Confirm Reject Revision' : 'Confirm Reject Listing'}
          destructive
          loading={submitting}
          onConfirm={() =>
            executeReview(
              { action: 'REJECT', reason: reason.trim() },
              kind === 'revision' ? 'Revision rejected' : 'Listing rejected',
            )
          }
        />
      </CardContent>
    </Card>
  )
}
