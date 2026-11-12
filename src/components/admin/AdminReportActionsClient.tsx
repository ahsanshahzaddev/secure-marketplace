'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, Play, Trash2, UserX, XCircle } from 'lucide-react'
import { Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, Label, Textarea, useToast } from '@/components/ui'
import type { AdminReportAction, ReportStatus } from '@/lib/validation/reports'
import type { AdminReportDetailDto } from '@/server/services/reports'

export function AdminReportActionsClient({ report }: { report: AdminReportDetailDto }) {
  const router = useRouter()
  const { notify } = useToast()
  const [resolutionNote, setResolutionNote] = useState('')
  const [pendingAction, setPendingAction] = useState<AdminReportAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const currentStatus: ReportStatus = report.status
  const isActive = currentStatus === 'OPEN' || currentStatus === 'REVIEWING'

  async function executeAction(action: AdminReportAction) {
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch(`/api/admin/reports/${report.id}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          resolutionNote: action === 'START_REVIEW' ? undefined : resolutionNote.trim(),
          expectedStatus: currentStatus,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        const msg =
          (typeof data?.error === 'object' ? data.error?.message : data?.error) ??
          'Unable to apply moderation action.'
        setError(msg)
        notify({ title: 'Action failed', description: msg, variant: 'error' })
        return
      }

      setPendingAction(null)
      setResolutionNote('')
      notify({
        title: 'Report updated',
        description: `Report #${report.id} updated cleanly.`,
        variant: 'success',
      })
      router.refresh()
    } catch {
      setError('Network error while saving moderation action.')
    } finally {
      setSubmitting(false)
    }
  }

  function requestAction(action: AdminReportAction) {
    setError(null)
    if (action !== 'START_REVIEW' && resolutionNote.trim().length < 5) {
      setError('Enter a clear resolution note (at least 5 characters) before closing or enforcing.')
      return
    }
    setPendingAction(action)
  }

  const confirmConfig: Record<
    AdminReportAction,
    { title: string; description: string; confirmLabel: string; destructive: boolean }
  > = {
    START_REVIEW: {
      title: 'Move report to Under Review?',
      description: 'Marks this report as actively being investigated by moderation.',
      confirmLabel: 'Start review',
      destructive: false,
    },
    DISMISS: {
      title: 'Dismiss report?',
      description:
        'Closes this report without listing removal or account suspension. Your resolution note will be stored.',
      confirmLabel: 'Dismiss report',
      destructive: false,
    },
    RESOLVE: {
      title: 'Mark report as Resolved?',
      description:
        'Marks this report as resolved with your moderation note without additional automatic actions.',
      confirmLabel: 'Resolve report',
      destructive: false,
    },
    REMOVE_LISTING: {
      title: `Remove listing "${report.removableTargetListing?.title ?? ''}"?`,
      description:
        'Delegates to SecureMarket listing removal: sets listing status to REMOVED, closes pending revisions, notifies the seller, and resolves this report.',
      confirmLabel: 'Remove listing & resolve',
      destructive: true,
    },
    SUSPEND_USER: {
      title: `Suspend user "${report.suspendableTargetUser?.displayName ?? ''}"?`,
      description:
        'Delegates to SecureMarket account suspension: sets account to SUSPENDED, revokes all active sessions immediately, and resolves this report.',
      confirmLabel: 'Suspend user & resolve',
      destructive: true,
    },
  }

  if (!isActive) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Moderation Outcome</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-700">
          <p>
            This report is <span className="font-semibold">{report.status}</span>
            {report.resolvedByName ? ` by ${report.resolvedByName}` : ''}.
          </p>
          {report.resolutionNote ? (
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Resolution note: </span>
              {report.resolutionNote}
            </p>
          ) : null}
        </CardContent>
      </Card>
    )
  }

  const activeConfirm = pendingAction ? confirmConfig[pendingAction] : null

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Moderation Actions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="admin-report-resolution-note">Resolution / Moderation Note</Label>
            <Textarea
              id="admin-report-resolution-note"
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Document the evidence reviewed and action taken..."
              disabled={submitting}
            />
            <p className="text-xs text-slate-500">
              Required for Dismiss, Resolve, Remove Listing, and Suspend User (min 5 characters).
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {currentStatus === 'OPEN' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => requestAction('START_REVIEW')}
                disabled={submitting}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Mark Under Review
              </Button>
            ) : null}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => requestAction('DISMISS')}
              disabled={submitting}
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Dismiss
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => requestAction('RESOLVE')}
              disabled={submitting}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Resolve
            </Button>

            {report.removableTargetListing ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => requestAction('REMOVE_LISTING')}
                disabled={submitting}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove Reported Listing
              </Button>
            ) : null}

            {report.suspendableTargetUser ? (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => requestAction('SUSPEND_USER')}
                disabled={submitting}
              >
                <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                Suspend {report.suspendableTargetUser.displayName}
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {activeConfirm && pendingAction ? (
        <ConfirmDialog
          open={Boolean(pendingAction)}
          onClose={() => {
            if (!submitting) setPendingAction(null)
          }}
          onConfirm={() => executeAction(pendingAction)}
          title={activeConfirm.title}
          description={activeConfirm.description}
          confirmLabel={activeConfirm.confirmLabel}
          destructive={activeConfirm.destructive}
          loading={submitting}
        />
      ) : null}
    </>
  )
}
