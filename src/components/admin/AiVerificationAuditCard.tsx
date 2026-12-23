'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bot, CheckCircle2, ShieldAlert, XCircle, AlertTriangle, MinusCircle } from 'lucide-react'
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
  Label,
  Textarea,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import type {
  AiCheckStatus,
  AiVerificationAuditRecord,
  AiVerificationDecision,
} from '@/server/providers/ai-verification-engine'

function decisionBadgeVariant(
  decision: AiVerificationDecision,
): 'success' | 'danger' | 'warning' {
  switch (decision) {
    case 'APPROVED':
      return 'success'
    case 'REJECTED':
      return 'danger'
    default:
      return 'warning'
  }
}

function checkStatusBadge(status: AiCheckStatus): {
  variant: 'success' | 'danger' | 'warning' | 'neutral'
  icon: typeof CheckCircle2
} {
  switch (status) {
    case 'PASSED':
      return { variant: 'success', icon: CheckCircle2 }
    case 'FAILED':
      return { variant: 'danger', icon: XCircle }
    case 'WARNING':
      return { variant: 'warning', icon: AlertTriangle }
    default:
      return { variant: 'neutral', icon: MinusCircle }
  }
}

function formatCheckName(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function AiVerificationAuditCard({
  audit,
  currentStatus,
  canOverride,
  overrideEndpoint,
  includeExpectedStatus = false,
}: {
  audit: AiVerificationAuditRecord | null
  currentStatus: string
  canOverride: boolean
  overrideEndpoint: string
  includeExpectedStatus?: boolean
}) {
  const router = useRouter()
  const { notify } = useToast()

  const [overrideReason, setOverrideReason] = useState('')
  const [overrideError, setOverrideError] = useState<string | null>(null)
  const [confirmAction, setConfirmAction] = useState<'OVERRIDE_APPROVE' | 'OVERRIDE_REJECT' | null>(
    null,
  )
  const [submitting, setSubmitting] = useState(false)

  async function executeOverride(action: 'OVERRIDE_APPROVE' | 'OVERRIDE_REJECT') {
    setOverrideError(null)
    if (overrideReason.trim().length < 5) {
      setOverrideError('Provide a clear override reason (at least 5 characters).')
      setConfirmAction(null)
      return
    }

    setSubmitting(true)
    const body: Record<string, unknown> = {
      action,
      reason: overrideReason.trim(),
    }
    if (includeExpectedStatus) {
      body.expectedStatus = currentStatus
    }

    const res = await postJson(overrideEndpoint, body)
    setSubmitting(false)
    setConfirmAction(null)

    if (!res.ok) {
      setOverrideError(res.message ?? 'Override failed.')
      notify({ title: 'Override failed', description: res.message, variant: 'error' })
      return
    }

    setOverrideReason('')
    notify({
      title: action === 'OVERRIDE_APPROVE' ? 'AI decision overridden: Approved' : 'AI decision overridden: Rejected',
      variant: 'success',
    })
    router.refresh()
  }

  return (
    <Card className="border-sky-200">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
              Autonomous AI Verification Audit
            </CardTitle>
            <CardDescription>
              Experimental Gemini verification audit trail. Administrators always retain final
              override authority.
            </CardDescription>
          </div>
          {audit ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={decisionBadgeVariant(audit.decision)}>AI: {audit.decision}</Badge>
              <Badge variant={audit.autoApplied ? 'info' : 'neutral'}>
                {audit.autoApplied
                  ? 'Auto-Applied'
                  : audit.decision === 'AI_ERROR'
                    ? 'Processing Error (Retry / Fallback)'
                    : 'Manual Review'}
              </Badge>
              {audit.override ? <Badge variant="warning">Admin Overridden</Badge> : null}
            </div>
          ) : (
            <Badge variant="neutral">Not Recorded</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 text-sm">
        {!audit ? (
          <p className="text-slate-600">
            No autonomous AI verification audit record exists for this submission.
          </p>
        ) : (
          <>
            {audit.override ? (
              <div
                role="status"
                className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-amber-950"
              >
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  Administrator Override Recorded ({audit.override.previousStatus} &rarr;{' '}
                  {audit.override.newStatus})
                </p>
                <p className="mt-1 text-sm text-amber-950">{audit.override.reason}</p>
                <p className="mt-1 text-xs text-amber-800">
                  By {audit.override.overriddenByLabel} ·{' '}
                  {new Date(audit.override.overriddenAt).toLocaleString()}
                </p>
              </div>
            ) : null}

            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-5">
              <div>
                <p className="text-xs text-slate-500">AI Decision</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                  {audit.decision}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Decision Confidence</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                  {audit.decisionConfidence ?? audit.confidence} / 100
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  {audit.verificationType === 'PROFILE' ? 'Identity Match Score' : 'Listing Match Score'}
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                  {typeof audit.matchScore === 'number' ? `${audit.matchScore} / 100` : 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Model / Provider</p>
                <p className="mt-0.5 font-mono text-xs font-medium text-slate-800">
                  {audit.model}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Processed At</p>
                <p className="mt-0.5 text-xs font-medium text-slate-800">
                  {new Date(audit.processedAt).toLocaleString()}
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">AI Summary</p>
              <p className="mt-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800">
                {audit.summary}
              </p>
            </div>

            {audit.reasons.length > 0 ? (
              <div>
                <p className="text-xs font-medium text-slate-500">Decision Reasons</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-700">
                  {audit.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {audit.checks.length > 0 ? (
              <div>
                <p className="text-xs font-medium text-slate-500">Individual Checks Performed</p>
                <div className="mt-1.5 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                  {audit.checks.map((chk, idx) => {
                    const meta = checkStatusBadge(chk.status)
                    const Icon = meta.icon
                    return (
                      <div key={idx} className="flex items-start justify-between gap-3 p-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-slate-900">
                            {formatCheckName(chk.name)}
                          </p>
                          <p className="text-xs text-slate-600">{chk.explanation}</p>
                        </div>
                        <Badge variant={meta.variant} className="inline-flex shrink-0 items-center gap-1">
                          <Icon className="h-3 w-3" aria-hidden="true" />
                          {chk.status}
                        </Badge>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}

            {canOverride ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-800">
                    Manual Administrator Override
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Override the automated AI decision. Original AI audit details remain preserved.
                  </p>
                </div>

                <div>
                  <Label htmlFor="aiOverrideReason" required>
                    Override Reason
                  </Label>
                  <Textarea
                    id="aiOverrideReason"
                    rows={2}
                    className="mt-1 bg-white"
                    placeholder="Explain why you are overriding the automated AI decision..."
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                  />
                  <FieldError message={overrideError ?? undefined} />
                </div>

                <div className="flex flex-wrap gap-2">
                  {currentStatus !== 'APPROVED' ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={submitting}
                      onClick={() => setConfirmAction('OVERRIDE_APPROVE')}
                    >
                      Override &amp; Approve
                    </Button>
                  ) : null}
                  {currentStatus !== 'REJECTED' ? (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      loading={submitting}
                      onClick={() => setConfirmAction('OVERRIDE_REJECT')}
                    >
                      Override &amp; Reject
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </>
        )}

        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
          <strong>Experimental Prototype Notice:</strong> AI verification is experimental and is not
          guaranteed proof of legal identity, ownership, authenticity, or fraud. Confidence scores
          are uncalibrated model outputs.
        </p>
      </CardContent>

      <ConfirmDialog
        open={confirmAction === 'OVERRIDE_APPROVE'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => executeOverride('OVERRIDE_APPROVE')}
        title="Override AI decision and Approve?"
        description="This will override the automated AI status and mark this submission as APPROVED. Your identity and reason will be logged."
        confirmLabel="Confirm Override & Approve"
        loading={submitting}
      />

      <ConfirmDialog
        open={confirmAction === 'OVERRIDE_REJECT'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => executeOverride('OVERRIDE_REJECT')}
        title="Override AI decision and Reject?"
        description="This will override the automated AI status and mark this submission as REJECTED. Your identity and reason will be logged."
        confirmLabel="Confirm Override & Reject"
        destructive
        loading={submitting}
      />
    </Card>
  )
}
