import Link from 'next/link'
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/ui'
import type { VerificationOverviewDto } from '@/server/services/verification'

export function VerificationStatusBanner({
  overview,
  showAction = true,
}: {
  overview: VerificationOverviewDto
  showAction?: boolean
}) {
  const { accountStatus, latestApplication, suspensionReason } = overview

  if (accountStatus === 'SUSPENDED') {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <p className="font-semibold">Your account is suspended.</p>
              <StatusBadge status="SUSPENDED" />
            </div>
            {suspensionReason ? (
              <p className="text-red-800">Reason: {suspensionReason}</p>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  if (accountStatus === 'VERIFIED') {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-2">
                <p className="font-semibold">Your identity has been verified.</p>
                <StatusBadge status="VERIFIED" />
              </div>
              <p className="mt-0.5 text-xs text-emerald-800">
                You have full verified user access across SecureMarket.
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (accountStatus === 'MORE_INFO_REQUIRED') {
    return (
      <div
        role="alert"
        className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <p className="font-semibold">Additional information is required.</p>
                <StatusBadge status="MORE_INFO_REQUIRED" />
              </div>
              {latestApplication?.infoRequestMessage ? (
                <p className="text-amber-900">
                  Admin note: {latestApplication.infoRequestMessage}
                </p>
              ) : null}
            </div>
          </div>
          {showAction ? (
            <Link
              href="/dashboard/verification"
              className="inline-flex h-9 items-center rounded-lg bg-amber-800 px-3.5 text-xs font-medium text-white hover:bg-amber-900"
            >
              Update &amp; Resubmit
            </Link>
          ) : null}
        </div>
      </div>
    )
  }

  if (accountStatus === 'REJECTED') {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-950"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <p className="font-semibold">Your application was rejected.</p>
                <StatusBadge status="REJECTED" />
              </div>
              {latestApplication?.rejectionReason ? (
                <p className="text-red-900">
                  Reason: {latestApplication.rejectionReason}
                </p>
              ) : null}
            </div>
          </div>
          {showAction ? (
            <Link
              href="/dashboard/verification"
              className="inline-flex h-9 items-center rounded-lg bg-red-700 px-3.5 text-xs font-medium text-white hover:bg-red-800"
            >
              Review &amp; Resubmit
            </Link>
          ) : null}
        </div>
      </div>
    )
  }

  if (accountStatus === 'UNDER_REVIEW') {
    const awaitingInitialReview = latestApplication?.status === 'SUBMITTED'
    return (
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#0f4c81]" aria-hidden="true" />
            <div>
              <div className="flex items-center gap-2">
                <p className="font-semibold">
                  {awaitingInitialReview
                    ? 'Your application is awaiting review.'
                    : 'Your application is currently being reviewed.'}
                </p>
                <StatusBadge status={latestApplication?.status ?? 'UNDER_REVIEW'} />
              </div>
              <p className="mt-0.5 text-xs text-sky-900">
                Attempt #{latestApplication?.attemptNumber ?? 1}. Admin review will approve or
                request updates.
              </p>
            </div>
          </div>
          {showAction ? (
            <Link
              href="/dashboard/verification"
              className="inline-flex h-9 items-center rounded-lg border border-sky-300 bg-white px-3.5 text-xs font-medium text-slate-900 hover:bg-sky-100"
            >
              View Status
            </Link>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <div className="flex items-center gap-2">
              <p className="font-semibold">Complete identity verification to unlock marketplace actions.</p>
              <Badge variant="warning">Pending</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Verify your email, phone, CNIC specimen documents, selfie, and device passkey.
            </p>
          </div>
        </div>
        {showAction ? (
          <Link
            href="/dashboard/verification"
            className="inline-flex h-9 items-center rounded-lg bg-[#0f4c81] px-3.5 text-xs font-medium text-white hover:bg-[#0c3d68]"
          >
            Continue Verification
          </Link>
        ) : null}
      </div>
    </div>
  )
}
