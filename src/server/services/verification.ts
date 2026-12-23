import { submitVerificationSchema, type FileKind } from '@/lib/validation/verification'
import type { StoredFile, VerificationApplication } from '@/payload-types'
import {
  formatAiApprovalReason,
  formatAiRejectionReason,
  makeAiErrorAuditRecord,
  makeNeedsReviewAuditRecord,
  type AiVerificationAuditRecord,
} from '../providers/ai-verification-engine'
import {
  AI_AUTO_REJECTION_REASON,
  makeUnavailableFaceComparisonResult,
  type CompareFacesInput,
  type FaceComparisonResult,
} from '../providers/gemini-face-comparison'
import {
  runAutonomousProfileVerification,
  type RunProfileAiVerificationInput,
  type RunProfileAiVerificationOptions,
  type RunProfileAiVerificationOutput,
} from '../providers/gemini-profile-verification'
import { identityCheckProvider, type IdentityPreCheckResult } from '../providers/identity-check'
import { defaultRateLimitStore } from '../security/rate-limit'
import { canDecodeStoredImage, readPrivateFileBytes } from '../storage/files'
import { assertAuthenticated, type AccountStatus, type Actor } from './actor'
import { ConflictError, ForbiddenError, RateLimitError, ValidationError } from './errors'
import { markFilesSuperseded, toStoredFileDto, type StoredFileDto } from './files'
import { getPayloadClient } from './payload-client'
import { listUserPasskeys, type WebAuthnCredentialDto } from './webauthn'

export interface VerificationApplicationSelfDto {
  id: number
  status: VerificationApplication['status']
  attemptNumber: number
  cnicNumber: string
  dateOfBirth: string
  address: string
  city: string
  infoRequestMessage: string | null
  rejectionReason: string | null
  preCheckResult: IdentityPreCheckResult | null
  submittedAt: string
}

export interface VerificationOverviewDto {
  accountStatus: AccountStatus
  fullName: string
  displayName: string
  emailVerified: boolean
  phoneVerified: boolean
  suspensionReason: string | null
  passkeys: WebAuthnCredentialDto[]
  activeFiles: {
    cnicFront: StoredFileDto | null
    cnicBack: StoredFileDto | null
    selfie: StoredFileDto | null
  }
  latestApplication: VerificationApplicationSelfDto | null
  canSubmit: boolean
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

function stripInternalAiFromPreCheck(
  raw: IdentityPreCheckResult | null | undefined,
): Omit<IdentityPreCheckResult, 'faceComparison' | 'aiVerification'> | null {
  if (!raw) return null
  const { faceComparison: _omitFace, aiVerification: _omitAi, ...safePreCheck } = raw
  void _omitFace
  void _omitAi
  return safePreCheck
}

function toVerificationApplicationSelfDto(
  doc: VerificationApplication,
): VerificationApplicationSelfDto {
  const decisions = Array.isArray(doc.decisions) ? doc.decisions : []
  const lastDecision = decisions[decisions.length - 1]
  const rejectionReason =
    doc.status === 'REJECTED' && lastDecision?.decision === 'REJECTED' ? lastDecision.reason : null

  return {
    id: doc.id,
    status: doc.status,
    attemptNumber: doc.attemptNumber,
    cnicNumber: doc.cnicNumber,
    dateOfBirth: doc.dateOfBirth.slice(0, 10),
    address: doc.address,
    city: doc.city ?? '',
    infoRequestMessage: doc.infoRequestMessage ?? null,
    rejectionReason,
    // Do not expose internal AI face-comparison results to ordinary user-facing API responses.
    preCheckResult: stripInternalAiFromPreCheck(
      doc.preCheckResult as IdentityPreCheckResult | null | undefined,
    ),
    submittedAt: doc.submittedAt,
  }
}

export async function getVerificationOverview(actor: Actor): Promise<VerificationOverviewDto> {
  const authed = assertAuthenticated(actor)
  const payload = await getPayloadClient()

  const [user, passkeys, filesRes, appsRes] = await Promise.all([
    payload.findByID({ collection: 'users', id: authed.userId, overrideAccess: true }),
    listUserPasskeys(authed),
    payload.find({
      collection: 'stored-files',
      where: {
        and: [
          { owner: { equals: authed.userId } },
          { kind: { in: ['CNIC_FRONT', 'CNIC_BACK', 'SELFIE'] } },
          { supersededAt: { exists: false } },
        ],
      },
      sort: '-createdAt',
      limit: 30,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'verification-applications',
      where: { user: { equals: authed.userId } },
      sort: '-attemptNumber',
      limit: 1,
      overrideAccess: true,
    }),
  ])

  const pickLatest = (kind: FileKind): StoredFileDto | null => {
    const found = filesRes.docs.find((f) => f.kind === kind)
    return found ? toStoredFileDto(found) : null
  }

  const latestAppDoc = appsRes.docs[0]
  const latestApplication = latestAppDoc ? toVerificationApplicationSelfDto(latestAppDoc) : null
  const canSubmit =
    user.accountStatus === 'PENDING' ||
    user.accountStatus === 'MORE_INFO_REQUIRED' ||
    user.accountStatus === 'REJECTED'

  return {
    accountStatus: user.accountStatus,
    fullName: user.fullName,
    displayName: user.displayName,
    emailVerified: Boolean(user.emailVerifiedAt),
    phoneVerified: Boolean(user.phoneVerifiedAt),
    suspensionReason: user.suspensionReason ?? null,
    passkeys,
    activeFiles: {
      cnicFront: pickLatest('CNIC_FRONT'),
      cnicBack: pickLatest('CNIC_BACK'),
      selfie: pickLatest('SELFIE'),
    },
    latestApplication,
    canSubmit,
  }
}

async function assertOwnedActiveKycFile(
  userId: number,
  fileId: number,
  expectedKind: 'CNIC_FRONT' | 'CNIC_BACK' | 'SELFIE',
): Promise<StoredFile> {
  const payload = await getPayloadClient()
  const doc = await payload
    .findByID({ collection: 'stored-files', id: fileId, overrideAccess: true })
    .catch(() => null)

  if (!doc) {
    throw new ValidationError(`Uploaded ${expectedKind} file was not found.`)
  }
  if (getRelId(doc.owner) !== userId) {
    throw new ValidationError(`You do not have permission to attach this ${expectedKind} file.`)
  }
  if (doc.kind !== expectedKind) {
    throw new ValidationError(`File type mismatch for ${expectedKind}.`)
  }
  if (doc.supersededAt) {
    throw new ValidationError(
      `This ${expectedKind} file has been superseded. Please upload a new file.`,
    )
  }
  return doc
}

export interface SubmitVerificationOptions {
  /**
   * Optional test hook for injecting a mocked face-comparison implementation.
   */
  compareFaces?: (input: CompareFacesInput) => Promise<FaceComparisonResult>
  /**
   * Optional test hook for injecting a mocked autonomous profile verification run.
   */
  runProfileAi?: (input: RunProfileAiVerificationInput) => Promise<RunProfileAiVerificationOutput>
  /**
   * Optional test hook for mocking only the Gemini CNIC front/back document check.
   */
  generateDocumentCheckText?: RunProfileAiVerificationOptions['generateDocumentCheckText']
}

export async function submitVerificationApplication(
  actor: Actor,
  rawInput: unknown,
  options: SubmitVerificationOptions = {},
): Promise<VerificationApplicationSelfDto> {
  const authed = assertAuthenticated(actor)
  const rate = await defaultRateLimitStore.consume(`verification-submit:${authed.userId}`, {
    limit: 10,
    windowMs: 60 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const input = submitVerificationSchema.parse(rawInput)
  const payload = await getPayloadClient()
  const user = await payload.findByID({
    collection: 'users',
    id: authed.userId,
    overrideAccess: true,
  })

  if (user.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended.')
  }
  if (user.accountStatus === 'VERIFIED') {
    throw new ForbiddenError('Your account is already verified.')
  }
  if (user.accountStatus === 'UNDER_REVIEW') {
    throw new ConflictError('An identity verification application is already under review.')
  }

  // Enforce single active application at the collection level as well.
  const activeApps = await payload.find({
    collection: 'verification-applications',
    where: {
      and: [{ user: { equals: user.id } }, { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } }],
    },
    limit: 1,
    overrideAccess: true,
  })
  if (activeApps.docs.length > 0) {
    throw new ConflictError('You already have an active identity verification application.')
  }

  const [frontFile, backFile, selfieFile] = await Promise.all([
    assertOwnedActiveKycFile(user.id, input.cnicFrontFileId, 'CNIC_FRONT'),
    assertOwnedActiveKycFile(user.id, input.cnicBackFileId, 'CNIC_BACK'),
    assertOwnedActiveKycFile(user.id, input.selfieFileId, 'SELFIE'),
  ])

  const decodableFlags = await Promise.all([
    canDecodeStoredImage(frontFile.storageKey),
    canDecodeStoredImage(backFile.storageKey),
    canDecodeStoredImage(selfieFile.storageKey),
  ])
  const imagesDecodable = decodableFlags.every(Boolean)
  if (!imagesDecodable) {
    throw new ValidationError('One or more uploaded verification images could not be decoded.')
  }

  const basePreCheck = await identityCheckProvider.runPreCheck({
    cnicNumber: input.cnicNumber,
    dateOfBirth: input.dateOfBirth,
    fullName: user.fullName,
    requiredDocumentsPresent: true,
    imagesDecodable,
    passkeyExists: false,
  })

  // Autonomous AI profile verification (CNIC front/back + face comparison).
  // Runs ONLY when user grants explicit AI consent; never blocks submission on API failure.
  let faceComparison: FaceComparisonResult
  let aiAudit: AiVerificationAuditRecord

  if (!input.aiFaceComparisonConsent) {
    faceComparison = makeUnavailableFaceComparisonResult(
      'AI comparison was not run because user consent was not provided.',
    )
    aiAudit = makeNeedsReviewAuditRecord({
      verificationType: 'PROFILE',
      summary: 'AI verification was skipped because user consent was not provided.',
      reasons: ['User did not consent to automated AI verification; routed for manual review.'],
      checks: [
        {
          name: 'user_ai_consent',
          status: 'SKIPPED',
          explanation: 'User opted out of automated AI verification.',
        },
      ],
    })
  } else {
    try {
      const [cnicFrontBuffer, cnicBackBuffer, selfieBuffer] = await Promise.all([
        readPrivateFileBytes(frontFile.storageKey),
        readPrivateFileBytes(backFile.storageKey),
        readPrivateFileBytes(selfieFile.storageKey),
      ])

      const profileAiInput: RunProfileAiVerificationInput = {
        cnicNumber: input.cnicNumber,
        dateOfBirth: input.dateOfBirth,
        fullName: user.fullName,
        cnicFrontBuffer,
        cnicFrontMimeType: frontFile.mimeType,
        cnicBackBuffer,
        cnicBackMimeType: backFile.mimeType,
        selfieBuffer,
        selfieMimeType: selfieFile.mimeType,
        consentGranted: true,
      }

      const aiOutput = options.runProfileAi
        ? await options.runProfileAi(profileAiInput)
        : await runAutonomousProfileVerification(profileAiInput, {
            compareFaces: options.compareFaces,
            generateDocumentCheckText: options.generateDocumentCheckText,
            // In automated tests where only compareFaces is mocked, avoid hitting real Gemini.
            apiKey:
              options.compareFaces && !options.generateDocumentCheckText
                ? ''
                : process.env.NODE_ENV === 'test' && !options.generateDocumentCheckText
                  ? ''
                  : undefined,
          })

      faceComparison = aiOutput.faceComparison
      aiAudit = aiOutput.audit
    } catch (error) {
      if (process.env.NODE_ENV !== 'test') {
        console.error('[verification] Autonomous AI profile verification step failed:', {
          timestamp: new Date().toISOString(),
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message.slice(0, 300) : String(error),
        })
      }
      faceComparison = makeUnavailableFaceComparisonResult('AI comparison could not be completed.')
      aiAudit = makeAiErrorAuditRecord({
        verificationType: 'PROFILE',
        summary: 'AI verification encountered a technical error; retry or admin review required.',
        reasons: ['Unexpected error during automated AI verification; no decision fabricated.'],
      })
    }
  }

  const autoApproved = aiAudit.decision === 'APPROVED' && aiAudit.autoApplied
  const autoRejected = aiAudit.decision === 'REJECTED' && aiAudit.autoApplied
  const initialAppStatus: VerificationApplication['status'] = autoApproved
    ? 'APPROVED'
    : autoRejected
      ? 'REJECTED'
      : 'SUBMITTED'

  const autoDecisionReason = autoApproved
    ? formatAiApprovalReason(aiAudit)
    : autoRejected
      ? faceComparison.autoRejected
        ? AI_AUTO_REJECTION_REASON
        : formatAiRejectionReason(aiAudit)
      : null

  const preCheckResult: IdentityPreCheckResult = {
    ...basePreCheck,
    faceComparison,
    aiVerification: aiAudit,
  }

  const previousApps = await payload.find({
    collection: 'verification-applications',
    where: { user: { equals: user.id } },
    sort: '-attemptNumber',
    limit: 1,
    overrideAccess: true,
  })
  const attemptNumber = (previousApps.docs[0]?.attemptNumber ?? 0) + 1
  const nowIso = new Date().toISOString()

  const createdApp = await payload.create({
    collection: 'verification-applications',
    overrideAccess: true,
    data: {
      user: user.id,
      status: initialAppStatus,
      cnicNumber: input.cnicNumber,
      dateOfBirth: input.dateOfBirth,
      address: input.address,
      city: input.city,
      preCheckResult: preCheckResult as unknown as Record<string, unknown>,
      submittedAt: nowIso,
      attemptNumber,
      decisions:
        autoApproved && autoDecisionReason
          ? [
              {
                decision: 'APPROVED',
                reason: autoDecisionReason,
                decidedBy: user.id,
                decidedAt: nowIso,
              },
            ]
          : autoRejected && autoDecisionReason
            ? [
                {
                  decision: 'REJECTED',
                  reason: autoDecisionReason,
                  decidedBy: user.id,
                  decidedAt: nowIso,
                },
              ]
            : undefined,
    },
  })

  // Record exact application ID in the audit record
  if (aiAudit.targetId === null) {
    const stampedAudit: AiVerificationAuditRecord = { ...aiAudit, targetId: createdApp.id }
    await payload.update({
      collection: 'verification-applications',
      id: createdApp.id,
      overrideAccess: true,
      data: {
        preCheckResult: {
          ...preCheckResult,
          aiVerification: stampedAudit,
        } as unknown as Record<string, unknown>,
      },
    })
  }

  // Attach chosen files to the new application, and supersede any replaced KYC uploads
  // so old documents remain accessible to admins while users lose access via GET /api/files/[id].
  const chosenIds = new Set([frontFile.id, backFile.id, selfieFile.id])
  for (const fileId of chosenIds) {
    await payload.update({
      collection: 'stored-files',
      id: fileId,
      overrideAccess: true,
      data: { application: createdApp.id },
    })
  }

  const allUserKycFiles = await payload.find({
    collection: 'stored-files',
    where: {
      and: [
        { owner: { equals: user.id } },
        { kind: { in: ['CNIC_FRONT', 'CNIC_BACK', 'SELFIE'] } },
        { supersededAt: { exists: false } },
      ],
    },
    limit: 100,
    overrideAccess: true,
  })

  const toSupersede = allUserKycFiles.docs.filter((f) => !chosenIds.has(f.id)).map((f) => f.id)
  await markFilesSuperseded(toSupersede)

  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: {
      accountStatus: autoApproved ? 'VERIFIED' : autoRejected ? 'REJECTED' : 'UNDER_REVIEW',
      verifiedAt: autoApproved ? nowIso : undefined,
      city: input.city,
    },
  })

  return toVerificationApplicationSelfDto(createdApp)
}
