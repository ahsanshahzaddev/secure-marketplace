'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ZoomIn } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Dialog,
  FieldError,
  Label,
  Textarea,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import type { AdminVerificationDetailDto } from '@/server/services/admin'

export function DocumentPreviewGrid({
  documents,
}: {
  documents: AdminVerificationDetailDto['documents']
}) {
  const [preview, setPreview] = useState<{ label: string; src: string } | null>(null)

  const slots = [
    { label: 'CNIC Front', fileId: documents.cnicFrontFileId },
    { label: 'CNIC Back', fileId: documents.cnicBackFileId },
    { label: 'Selfie', fileId: documents.selfieFileId },
  ]

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        {slots.map((slot) => (
          <div key={slot.label} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">{slot.label}</span>
              {slot.fileId ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreview({ label: slot.label, src: `/api/files/${slot.fileId}` })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0f4c81] hover:underline cursor-pointer"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Enlarge
                </button>
              ) : null}
            </div>

            {slot.fileId ? (
              <button
                type="button"
                onClick={() =>
                  setPreview({ label: slot.label, src: `/api/files/${slot.fileId}` })
                }
                className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/files/${slot.fileId}`}
                  alt={slot.label}
                  className="h-44 w-full object-contain"
                />
              </button>
            ) : (
              <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                Document unavailable
              </div>
            )}
          </div>
        ))}
      </div>

      <Dialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.label ?? 'Document Preview'}
        footer={
          <Button variant="outline" onClick={() => setPreview(null)}>
            Close
          </Button>
        }
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview.src}
            alt={preview.label}
            className="max-h-[70vh] w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
          />
        ) : null}
      </Dialog>
    </>
  )
}

export function VerificationReviewActions({
  applicationId,
  status,
  isAutoRejected = false,
}: {
  applicationId: number
  status: AdminVerificationDetailDto['status']
  isAutoRejected?: boolean
}) {
  const router = useRouter()
  const { notify } = useToast()

  const [loading, setLoading] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [moreInfoMessage, setMoreInfoMessage] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [infoError, setInfoError] = useState<string | null>(null)

  const [confirmAction, setConfirmAction] = useState<
    null | 'APPROVE' | 'REJECT' | 'REQUEST_MORE_INFO'
  >(null)

  const isTerminal =
    status === 'APPROVED' || status === 'REJECTED' || status === 'MORE_INFO_REQUIRED'

  async function submitAction(
    payload:
      | { action: 'START_REVIEW' }
      | { action: 'APPROVE' }
      | { action: 'REJECT'; reason: string }
      | { action: 'REQUEST_MORE_INFO'; message: string },
  ) {
    setLoading(true)
    const res = await postJson(`/api/admin/verifications/${applicationId}/review`, payload)
    setLoading(false)
    setConfirmAction(null)

    if (!res.ok) {
      notify({
        title: 'Action failed',
        description: res.message ?? 'Could not update application.',
        variant: 'error',
      })
      return
    }

    notify({
      title: 'Application updated',
      description: 'Decision recorded and applicant notified.',
      variant: 'success',
    })
    router.refresh()
  }

  if (isTerminal) {
    return (
      <Card className={isAutoRejected ? 'border-red-200 bg-red-50/40' : undefined}>
        <CardHeader>
          <CardTitle>
            {isAutoRejected ? 'Automatically Rejected by AI' : 'Final Decision Recorded'}
          </CardTitle>
          <CardDescription>
            {isAutoRejected
              ? 'This application was automatically rejected by Gemini AI face comparison due to a high-confidence mismatch. It is closed in terminal status (REJECTED); the user may submit a new attempt with clearer images.'
              : `This application is in terminal status (${status}) and cannot be modified. Rejected or MORE_INFO_REQUIRED users submit a new attempt to reapply.`}
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Review Decision</CardTitle>
        <CardDescription>
          Transitions follow SUBMITTED → UNDER_REVIEW → APPROVED / REJECTED / MORE_INFO_REQUIRED.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap gap-3">
          {status === 'SUBMITTED' ? (
            <Button
              variant="outline"
              onClick={() => submitAction({ action: 'START_REVIEW' })}
              loading={loading}
            >
              Start Review
            </Button>
          ) : null}

          <Button
            variant="primary"
            onClick={() => setConfirmAction('APPROVE')}
            disabled={loading}
          >
            Approve &amp; Verify User
          </Button>
        </div>

        <div className="grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="moreInfoMessage" required>
              Request More Information
            </Label>
            <Textarea
              id="moreInfoMessage"
              rows={3}
              placeholder="Explain what needs to be re-uploaded or corrected..."
              value={moreInfoMessage}
              hasError={Boolean(infoError)}
              onChange={(e) => {
                setMoreInfoMessage(e.target.value)
                setInfoError(null)
              }}
            />
            <FieldError message={infoError} />
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => {
                if (moreInfoMessage.trim().length < 5) {
                  setInfoError('Enter at least 5 characters explaining what is needed.')
                  return
                }
                setConfirmAction('REQUEST_MORE_INFO')
              }}
            >
              Request More Info
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="rejectReason" required>
              Reject Application
            </Label>
            <Textarea
              id="rejectReason"
              rows={3}
              placeholder="Mandatory rejection reason..."
              value={rejectReason}
              hasError={Boolean(rejectError)}
              onChange={(e) => {
                setRejectReason(e.target.value)
                setRejectError(null)
              }}
            />
            <FieldError message={rejectError} />
            <Button
              variant="danger"
              disabled={loading}
              onClick={() => {
                if (rejectReason.trim().length < 5) {
                  setRejectError('Enter a mandatory rejection reason (at least 5 characters).')
                  return
                }
                setConfirmAction('REJECT')
              }}
            >
              Reject Application
            </Button>
          </div>
        </div>
      </CardContent>

      <ConfirmDialog
        open={confirmAction === 'APPROVE'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => submitAction({ action: 'APPROVE' })}
        title="Approve verification application?"
        description="This marks the application APPROVED and promotes the user to VERIFIED."
        confirmLabel="Approve & Verify"
        loading={loading}
      />

      <ConfirmDialog
        open={confirmAction === 'REQUEST_MORE_INFO'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() =>
          submitAction({ action: 'REQUEST_MORE_INFO', message: moreInfoMessage.trim() })
        }
        title="Request additional information?"
        description="The user will see your message and can resubmit a new application attempt."
        confirmLabel="Send Request"
        loading={loading}
      />

      <ConfirmDialog
        open={confirmAction === 'REJECT'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => submitAction({ action: 'REJECT', reason: rejectReason.trim() })}
        title="Reject verification application?"
        description="This finalizes this attempt as REJECTED and notifies the user with your reason."
        confirmLabel="Reject Application"
        destructive
        loading={loading}
      />
    </Card>
  )
}
