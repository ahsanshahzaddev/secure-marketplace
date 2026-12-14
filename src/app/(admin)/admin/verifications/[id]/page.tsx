import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, Sparkles } from 'lucide-react'
import type { FaceComparisonStatus } from '@/server/providers/gemini-face-comparison'
import {
  DocumentPreviewGrid,
  VerificationReviewActions,
} from '@/components/admin/VerificationReviewClient'
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '@/components/ui'
import {
  getVerificationApplicationDetail,
  NotFoundError,
  requireAdmin,
} from '@/server/services'

export const dynamic = 'force-dynamic'

function getFaceComparisonBadge(status: FaceComparisonStatus): {
  label: string
  variant: 'success' | 'warning' | 'neutral' | 'danger'
} {
  switch (status) {
    case 'POSSIBLE_MATCH':
      return { label: 'Possible Match', variant: 'success' }
    case 'POSSIBLE_MISMATCH':
      return { label: 'Possible Mismatch', variant: 'warning' }
    case 'INCONCLUSIVE':
      return { label: 'Inconclusive', variant: 'neutral' }
    case 'UNAVAILABLE':
    default:
      return { label: 'Unavailable', variant: 'danger' }
  }
}

export default async function AdminVerificationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const admin = await requireAdmin()
  const { id } = await params
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) {
    notFound()
  }

  let detail
  try {
    detail = await getVerificationApplicationDetail(admin, numericId)
  } catch (err) {
    if (err instanceof NotFoundError) notFound()
    throw err
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/verifications"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f4c81] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Verification Queue
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Application #{detail.id} (Attempt #{detail.attemptNumber})
          </h1>
          <p className="text-sm text-slate-600">
            Submitted {new Date(detail.submittedAt).toLocaleString()}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={detail.status} />
          {detail.isAutoRejected ? <Badge variant="danger">Auto-Rejected by AI</Badge> : null}
          <Link
            href={`/admin/users/${detail.applicant.userId}`}
            className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            View User Profile
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Applicant Information</CardTitle>
            <CardDescription>Submitted identity details for human review.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Full Name</p>
              <p className="font-medium text-slate-900">{detail.applicant.fullName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Display Name</p>
              <p className="font-medium text-slate-900">{detail.applicant.displayName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Email</p>
              <p className="font-medium text-slate-900">{detail.applicant.email}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Phone</p>
              <p className="font-medium text-slate-900">{detail.applicant.phone}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">CNIC Number</p>
              <p className="font-mono font-semibold text-slate-900">{detail.applicant.cnicNumber}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Date of Birth</p>
              <p className="font-medium text-slate-900">{detail.applicant.dateOfBirth}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">City</p>
              <p className="font-medium text-slate-900">{detail.applicant.city || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Current Account Status</p>
              <StatusBadge status={detail.applicant.accountStatus} />
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-slate-500">Address</p>
              <p className="font-medium text-slate-900">{detail.applicant.address}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verification Signals &amp; Simulated Pre-Check</CardTitle>
            <CardDescription>
              Automated pre-check is simulated and is not proof of identity.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge variant={detail.applicant.emailVerified ? 'success' : 'warning'}>
                Email: {detail.applicant.emailVerified ? 'Verified' : 'Unverified'}
              </Badge>
              <Badge variant={detail.applicant.phoneVerified ? 'success' : 'warning'}>
                Phone: {detail.applicant.phoneVerified ? 'Verified' : 'Unverified'}
              </Badge>
              <Badge variant={detail.passkeys.length > 0 ? 'success' : 'warning'}>
                Passkeys: {detail.passkeys.length}
              </Badge>
            </div>

            {detail.passkeys.length > 0 ? (
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-700">Registered Passkeys (WebAuthn)</p>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                  {detail.passkeys.map((pk) => (
                    <li key={pk.id}>
                      {pk.deviceLabel} — registered {new Date(pk.createdAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {detail.preCheckResult ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Automated pre-check (simulated)
                  </p>
                  <Badge variant={detail.preCheckResult.allChecksPassed ? 'info' : 'warning'}>
                    {detail.preCheckResult.allChecksPassed ? 'Passed (Simulated)' : 'Flagged (Simulated)'}
                  </Badge>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                  <li>CNIC format valid: {detail.preCheckResult.cnicFormatValid ? 'Yes' : 'No'}</li>
                  <li>Age 18+ eligible: {detail.preCheckResult.ageEligible ? 'Yes' : 'No'}</li>
                  <li>Documents present: {detail.preCheckResult.requiredDocumentsPresent ? 'Yes' : 'No'}</li>
                  <li>Images decodable: {detail.preCheckResult.imagesDecodable ? 'Yes' : 'No'}</li>
                  <li>Passkey exists: {detail.preCheckResult.passkeyExists ? 'Yes' : 'No'}</li>
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
                AI Face Comparison
              </CardTitle>
              <CardDescription>
                Experimental AI-assisted visual comparison between the CNIC front portrait and
                selfie.
              </CardDescription>
            </div>
            {detail.preCheckResult?.faceComparison ? (
              <Badge
                variant={getFaceComparisonBadge(detail.preCheckResult.faceComparison.status).variant}
              >
                {getFaceComparisonBadge(detail.preCheckResult.faceComparison.status).label}
              </Badge>
            ) : (
              <Badge variant="neutral">Not Available</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {detail.isAutoRejected ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-red-950"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-red-800">
                Automatically Rejected by AI
              </p>
              <p className="mt-1 text-sm text-red-900">
                {detail.decisions.find((d) => d.isAutomated)?.reason ??
                  'Automatically rejected by AI face verification due to a high-confidence mismatch.'}
              </p>
            </div>
          ) : null}

          {detail.preCheckResult?.faceComparison ? (
            <>
              <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-slate-500">AI Assessment Status</p>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {detail.preCheckResult.faceComparison.status}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Confidence Category</p>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {detail.preCheckResult.faceComparison.confidence}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Checked At</p>
                  <p className="mt-0.5 text-xs font-medium text-slate-800">
                    {new Date(detail.preCheckResult.faceComparison.checkedAt).toLocaleString()}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500">Explanation</p>
                <p className="mt-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800">
                  {detail.preCheckResult.faceComparison.explanation}
                </p>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-600">
              No AI face comparison result was recorded for this application.
            </p>
          )}

          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
            <strong>Experimental AI Assessment:</strong> This output is generated by a
            general-purpose multimodal AI model and is <strong>not</strong> a calibrated biometric
            match score or proof of legal identity. Always inspect the CNIC and selfie images
            directly before approving or rejecting.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Submitted Identity Documents</CardTitle>
          <CardDescription>
            Streamed from private storage through the authorized endpoint. Click any image to
            enlarge.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DocumentPreviewGrid documents={detail.documents} />
        </CardContent>
      </Card>

      <VerificationReviewActions
        applicationId={detail.id}
        status={detail.status}
        isAutoRejected={detail.isAutoRejected}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Decision History (This Attempt)</CardTitle>
          </CardHeader>
          <CardContent>
            {detail.decisions.length === 0 ? (
              <p className="text-sm text-slate-600">No decisions recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {detail.decisions.map((d, idx) => (
                  <li key={idx} className="space-y-1 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={d.decision} />
                        {d.isAutomated ? <Badge variant="danger">Automated AI</Badge> : null}
                      </div>
                      <span className="text-xs text-slate-500">
                        {new Date(d.decidedAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-800">{d.reason}</p>
                    <p className="text-xs text-slate-500">By {d.decidedByLabel}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Previous Application Attempts</CardTitle>
          </CardHeader>
          <CardContent>
            {detail.previousAttempts.length === 0 ? (
              <p className="text-sm text-slate-600">No previous attempts.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {detail.previousAttempts.map((prev) => (
                  <li key={prev.id} className="flex items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-medium text-slate-900">
                        Attempt #{prev.attemptNumber} (#{prev.id})
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(prev.submittedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={prev.status} />
                      <Link
                        href={`/admin/verifications/${prev.id}`}
                        className="text-xs font-medium text-[#0f4c81] hover:underline"
                      >
                        Inspect
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
