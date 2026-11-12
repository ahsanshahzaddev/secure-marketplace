'use client'

import { useState, type FormEvent } from 'react'
import { Flag } from 'lucide-react'
import { Button, Dialog, Label, Select, Textarea, useToast, type ButtonVariant } from '@/components/ui'
import {
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  type ReportReason,
  type ReportTargetType,
} from '@/lib/validation/reports'

export function ReportDialogButton({
  targetType,
  targetId,
  buttonLabel = 'Report',
  title,
  description,
  variant = 'outline',
  size = 'sm',
  className,
}: {
  targetType: ReportTargetType
  targetId: number
  buttonLabel?: string
  title?: string
  description?: string
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const { notify } = useToast()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReason>('SCAM_OR_FRAUD')
  const [details, setDetails] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const resolvedTitle =
    title ??
    (targetType === 'LISTING'
      ? 'Report listing'
      : targetType === 'USER'
        ? 'Report user account'
        : 'Report conversation')

  const resolvedDescription =
    description ??
    'Our moderation team reviews every report. Provide clear context so admins can act quickly.'

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    const trimmed = details.trim()
    if (trimmed.length < 10) {
      setError('Please describe the issue in at least 10 characters.')
      return
    }
    if (trimmed.length > 1500) {
      setError('Details cannot exceed 1,500 characters.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          details: trimmed,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const message =
          (typeof data?.error === 'object' ? data.error?.message : data?.error) ??
          'Unable to submit report right now. Please try again.'
        setError(message)
        notify({
          title: res.status === 409 ? 'Already reported' : 'Report not submitted',
          description: message,
          variant: res.status === 409 ? 'warning' : 'error',
        })
        return
      }

      notify({
        title: 'Report submitted',
        description: 'Track review updates anytime under Dashboard → Reports.',
        variant: 'success',
      })
      setDetails('')
      setReason('SCAM_OR_FRAUD')
      setOpen(false)
    } catch {
      setError('Network error while submitting report. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
        className={className}
      >
        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        {buttonLabel}
      </Button>

      <Dialog
        open={open}
        onClose={() => {
          if (!submitting) setOpen(false)
        }}
        title={resolvedTitle}
        description={resolvedDescription}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              {error}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={`report-reason-${targetType}-${targetId}`} required>
              Reason
            </Label>
            <Select
              id={`report-reason-${targetType}-${targetId}`}
              value={reason}
              onChange={(e) => setReason(e.target.value as ReportReason)}
              disabled={submitting}
            >
              {REPORT_REASONS.map((code) => (
                <option key={code} value={code}>
                  {REPORT_REASON_LABELS[code]}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`report-details-${targetType}-${targetId}`} required>
              Details
            </Label>
            <Textarea
              id={`report-details-${targetType}-${targetId}`}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="Explain what happened, suspicious behavior, or policy concerns..."
              disabled={submitting}
            />
            <p className="text-xs text-slate-500">{details.trim().length}/1500 characters</p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" size="sm" loading={submitting}>
              Submit report
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}
