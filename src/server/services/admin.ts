import type { Where } from 'payload'
import {
  adminUserListQuerySchema,
  adminVerificationListQuerySchema,
  reviewApplicationActionSchema,
  suspendUserSchema,
} from '@/lib/validation/admin'
import type { User, VerificationApplication } from '@/payload-types'
import { emailProvider } from '../providers/email'
import type { AiVerificationAuditRecord } from '../providers/ai-verification-engine'
import { AI_AUTO_REJECTION_REASON } from '../providers/gemini-face-comparison'
import type { IdentityPreCheckResult } from '../providers/identity-check'
import { defaultRateLimitStore } from '../security/rate-limit'
import { assertAdmin, type AccountStatus, type Actor, type UserRole } from './actor'
import { ConflictError, ForbiddenError, NotFoundError, RateLimitError } from './errors'
import { getPayloadClient, withPayloadTransaction } from './payload-client'
import { revokeAllUserSessions } from './session'
import { toWebAuthnCredentialDto, type WebAuthnCredentialDto } from './webauthn'

export interface AdminDashboardStatsDto {
  totalUsers: number
  verifiedUsers: number
  pendingApplications: number
  underReviewApplications: number
  rejectedApplications: number
  moreInfoApplications: number
  totalListings: number
  pendingNewListings: number
  pendingRevisions: number
  totalPendingApprovals: number
  approvedListings: number
  rejectedListings: number
  removedListings: number
  totalCategories: number
  openReports: number
  reviewingReports: number
  reportedUsersCount: number
  reportedListingsCount: number
}

export interface AdminVerificationListItemDto {
  id: number
  userId: number
  applicantName: string
  applicantDisplayName: string
  applicantEmail: string
  submittedAt: string
  attemptNumber: number
  status: VerificationApplication['status']
  preCheckPassed: boolean | null
}

export interface AdminVerificationDecisionDto {
  decision: string
  reason: string
  decidedById: number
  decidedByLabel: string
  decidedAt: string
  isAutomated: boolean
}

export interface AdminVerificationDetailDto {
  id: number
  status: VerificationApplication['status']
  isAutoRejected: boolean
  isAutoApproved: boolean
  canOverrideAiDecision: boolean
  attemptNumber: number
  submittedAt: string
  infoRequestMessage: string | null
  preCheckResult: IdentityPreCheckResult | null
  aiVerification: AiVerificationAuditRecord | null
  decisions: AdminVerificationDecisionDto[]
  applicant: {
    userId: number
    fullName: string
    displayName: string
    email: string
    phone: string
    accountStatus: AccountStatus
    emailVerified: boolean
    phoneVerified: boolean
    cnicNumber: string
    dateOfBirth: string
    address: string
    city: string
  }
  documents: {
    cnicFrontFileId: number | null
    cnicBackFileId: number | null
    selfieFileId: number | null
  }
  passkeys: WebAuthnCredentialDto[]
  previousAttempts: Array<{
    id: number
    attemptNumber: number
    status: VerificationApplication['status']
    submittedAt: string
    decisions: AdminVerificationDecisionDto[]
  }>
}

export interface AdminUserListItemDto {
  id: number
  fullName: string
  displayName: string
  email: string
  phone: string
  role: UserRole
  accountStatus: AccountStatus
  createdAt: string
}

export interface AdminUserDetailDto {
  id: number
  fullName: string
  displayName: string
  email: string
  phone: string
  role: UserRole
  accountStatus: AccountStatus
  emailVerifiedAt: string | null
  phoneVerifiedAt: string | null
  verifiedAt: string | null
  suspensionReason: string | null
  city: string | null
  createdAt: string
  applications: Array<{
    id: number
    attemptNumber: number
    status: VerificationApplication['status']
    submittedAt: string
    decisionsCount: number
  }>
}

export interface PaginatedResult<T> {
  items: T[]
  page: number
  limit: number
  totalDocs: number
  totalPages: number
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

function isApplicationAutoRejected(doc: VerificationApplication): boolean {
  if (doc.status !== 'REJECTED') return false
  const preCheck = doc.preCheckResult as IdentityPreCheckResult | null | undefined
  if (preCheck?.aiVerification?.override) return false
  if (preCheck?.aiVerification?.autoApplied && preCheck.aiVerification.decision === 'REJECTED') {
    return true
  }
  if (preCheck?.faceComparison?.autoRejected === true) {
    return true
  }
  const decisions = Array.isArray(doc.decisions) ? doc.decisions : []
  return decisions.some(
    (d) =>
      d.decision === 'REJECTED' &&
      (d.reason === AI_AUTO_REJECTION_REASON ||
        d.reason.startsWith('Automatically rejected by AI')),
  )
}

function isApplicationAutoApproved(doc: VerificationApplication): boolean {
  if (doc.status !== 'APPROVED') return false
  const preCheck = doc.preCheckResult as IdentityPreCheckResult | null | undefined
  if (preCheck?.aiVerification?.override) return false
  return Boolean(
    preCheck?.aiVerification?.autoApplied && preCheck.aiVerification.decision === 'APPROVED',
  )
}

function mapDecisions(doc: VerificationApplication): AdminVerificationDecisionDto[] {
  const raw = Array.isArray(doc.decisions) ? doc.decisions : []
  const applicantUserId = getRelId(doc.user)
  const preCheck = doc.preCheckResult as IdentityPreCheckResult | null | undefined
  const hasAutoDecision =
    Boolean(preCheck?.aiVerification?.autoApplied) || Boolean(preCheck?.faceComparison?.autoRejected)

  return raw.map((d) => {
    const deciderObj = typeof d.decidedBy === 'object' && d.decidedBy !== null ? d.decidedBy : null
    const decidedById = deciderObj ? deciderObj.id : Number(d.decidedBy)
    const isAutomated =
      d.reason === AI_AUTO_REJECTION_REASON ||
      d.reason.startsWith('Automatically rejected by AI') ||
      d.reason.startsWith('Automatically approved by AI') ||
      (hasAutoDecision && applicantUserId !== null && decidedById === applicantUserId)
    const decidedByLabel = isAutomated
      ? 'Automated AI Verification (Gemini)'
      : deciderObj
        ? `${deciderObj.displayName} (${deciderObj.email})`
        : `Admin #${decidedById}`
    return {
      decision: d.decision,
      reason: d.reason,
      decidedById,
      decidedByLabel,
      decidedAt: d.decidedAt,
      isAutomated,
    }
  })
}

async function enforceAdminRateLimit(adminId: number, action: string): Promise<void> {
  const rate = await defaultRateLimitStore.consume(`admin:${action}:${adminId}`, {
    limit: 60,
    windowMs: 10 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }
}

export async function getAdminDashboardStats(actor: Actor): Promise<AdminDashboardStatsDto> {
  assertAdmin(actor)
  const payload = await getPayloadClient()

  const [
    totalUsers,
    verifiedUsers,
    pendingApplications,
    underReviewApplications,
    rejectedApplications,
    moreInfoApplications,
    totalListings,
    pendingNewListings,
    pendingRevisions,
    approvedListings,
    rejectedListings,
    removedListings,
    totalCategories,
    openReports,
    reviewingReports,
    activeUserReports,
    activeListingReports,
  ] = await Promise.all([
    payload.count({ collection: 'users', overrideAccess: true }),
    payload.count({
      collection: 'users',
      where: { accountStatus: { equals: 'VERIFIED' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'verification-applications',
      where: { status: { equals: 'SUBMITTED' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'verification-applications',
      where: { status: { equals: 'UNDER_REVIEW' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'verification-applications',
      where: { status: { equals: 'REJECTED' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'verification-applications',
      where: { status: { equals: 'MORE_INFO_REQUIRED' } },
      overrideAccess: true,
    }),
    payload.count({ collection: 'listings', overrideAccess: true }),
    payload.count({
      collection: 'listings',
      where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'listing-revisions',
      where: { status: { in: ['PENDING', 'UNDER_REVIEW'] } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'listings',
      where: { status: { equals: 'APPROVED' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'listings',
      where: { status: { equals: 'REJECTED' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'listings',
      where: { status: { equals: 'REMOVED' } },
      overrideAccess: true,
    }),
    payload.count({ collection: 'categories', overrideAccess: true }),
    payload.count({
      collection: 'reports',
      where: { status: { equals: 'OPEN' } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'reports',
      where: { status: { equals: 'REVIEWING' } },
      overrideAccess: true,
    }),
    payload.find({
      collection: 'reports',
      where: {
        and: [
          { targetType: { equals: 'USER' } },
          { status: { in: ['OPEN', 'REVIEWING'] } },
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'reports',
      where: {
        and: [
          { targetType: { equals: 'LISTING' } },
          { status: { in: ['OPEN', 'REVIEWING'] } },
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const reportedUsersSet = new Set<number>()
  for (const rep of activeUserReports.docs) {
    const id = typeof rep.targetUser === 'object' ? rep.targetUser?.id : rep.targetUser
    if (typeof id === 'number') reportedUsersSet.add(id)
  }

  const reportedListingsSet = new Set<number>()
  for (const rep of activeListingReports.docs) {
    const id = typeof rep.targetListing === 'object' ? rep.targetListing?.id : rep.targetListing
    if (typeof id === 'number') reportedListingsSet.add(id)
  }

  return {
    totalUsers: totalUsers.totalDocs,
    verifiedUsers: verifiedUsers.totalDocs,
    pendingApplications: pendingApplications.totalDocs,
    underReviewApplications: underReviewApplications.totalDocs,
    rejectedApplications: rejectedApplications.totalDocs,
    moreInfoApplications: moreInfoApplications.totalDocs,
    totalListings: totalListings.totalDocs,
    pendingNewListings: pendingNewListings.totalDocs,
    pendingRevisions: pendingRevisions.totalDocs,
    totalPendingApprovals: pendingNewListings.totalDocs + pendingRevisions.totalDocs,
    approvedListings: approvedListings.totalDocs,
    rejectedListings: rejectedListings.totalDocs,
    removedListings: removedListings.totalDocs,
    totalCategories: totalCategories.totalDocs,
    openReports: openReports.totalDocs,
    reviewingReports: reviewingReports.totalDocs,
    reportedUsersCount: reportedUsersSet.size,
    reportedListingsCount: reportedListingsSet.size,
  }
}

export async function listVerificationApplications(
  actor: Actor,
  rawQuery: unknown = {},
): Promise<PaginatedResult<AdminVerificationListItemDto>> {
  assertAdmin(actor)
  const query = adminVerificationListQuerySchema.parse(rawQuery)
  const payload = await getPayloadClient()

  const conditions: Where[] = []
  if (query.status !== 'ALL') {
    conditions.push({ status: { equals: query.status } })
  }

  if (query.search) {
    const matchedUsers = await payload.find({
      collection: 'users',
      where: {
        or: [
          { fullName: { contains: query.search } },
          { displayName: { contains: query.search } },
          { email: { contains: query.search } },
        ],
      },
      limit: 100,
      overrideAccess: true,
    })
    const ids = matchedUsers.docs.map((u) => u.id)
    if (ids.length === 0) {
      return { items: [], page: query.page, limit: query.limit, totalDocs: 0, totalPages: 1 }
    }
    conditions.push({ user: { in: ids } })
  }

  const where: Where | undefined =
    conditions.length === 0 ? undefined : conditions.length === 1 ? conditions[0] : { and: conditions }

  const res = await payload.find({
    collection: 'verification-applications',
    where,
    sort: query.sort === 'oldest' ? 'submittedAt' : '-submittedAt',
    page: query.page,
    limit: query.limit,
    depth: 1,
    overrideAccess: true,
  })

  const items: AdminVerificationListItemDto[] = res.docs.map((doc) => {
    const userObj = typeof doc.user === 'object' && doc.user !== null ? doc.user : null
    const preCheck = doc.preCheckResult as IdentityPreCheckResult | null | undefined
    return {
      id: doc.id,
      userId: userObj ? userObj.id : Number(doc.user),
      applicantName: userObj?.fullName ?? 'Unknown user',
      applicantDisplayName: userObj?.displayName ?? 'Unknown',
      applicantEmail: userObj?.email ?? '',
      submittedAt: doc.submittedAt,
      attemptNumber: doc.attemptNumber,
      status: doc.status,
      preCheckPassed: typeof preCheck?.allChecksPassed === 'boolean' ? preCheck.allChecksPassed : null,
    }
  })

  return {
    items,
    page: res.page ?? query.page,
    limit: res.limit,
    totalDocs: res.totalDocs,
    totalPages: Math.max(1, res.totalPages),
  }
}

export async function getVerificationApplicationDetail(
  actor: Actor,
  applicationId: number,
): Promise<AdminVerificationDetailDto> {
  assertAdmin(actor)
  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    throw new NotFoundError('Verification application not found.')
  }

  const payload = await getPayloadClient()
  const app = await payload
    .findByID({
      collection: 'verification-applications',
      id: applicationId,
      depth: 2,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!app) {
    throw new NotFoundError('Verification application not found.')
  }

  const userDoc =
    typeof app.user === 'object' && app.user !== null
      ? app.user
      : await payload.findByID({ collection: 'users', id: app.user, overrideAccess: true })

  const [appFilesRes, userKycFilesRes, passkeysRes, allAttemptsRes] = await Promise.all([
    payload.find({
      collection: 'stored-files',
      where: { application: { equals: app.id } },
      limit: 20,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'stored-files',
      where: {
        and: [
          { owner: { equals: userDoc.id } },
          { kind: { in: ['CNIC_FRONT', 'CNIC_BACK', 'SELFIE'] } },
          { supersededAt: { exists: false } },
        ],
      },
      sort: '-createdAt',
      limit: 20,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'webauthn-credentials',
      where: { user: { equals: userDoc.id } },
      sort: '-createdAt',
      limit: 20,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'verification-applications',
      where: { user: { equals: userDoc.id } },
      sort: '-attemptNumber',
      depth: 1,
      limit: 25,
      overrideAccess: true,
    }),
  ])

  const pickFileId = (kind: 'CNIC_FRONT' | 'CNIC_BACK' | 'SELFIE'): number | null => {
    const direct = appFilesRes.docs.find((f) => f.kind === kind)
    if (direct) return direct.id
    // If a file was reused by a newer attempt, fall back to the user's non-superseded file.
    const active = userKycFilesRes.docs.find((f) => f.kind === kind)
    return active?.id ?? null
  }

  const previousAttempts = allAttemptsRes.docs
    .filter((a) => a.id !== app.id)
    .map((a) => ({
      id: a.id,
      attemptNumber: a.attemptNumber,
      status: a.status,
      submittedAt: a.submittedAt,
      decisions: mapDecisions(a),
    }))

  const preCheckTyped = (app.preCheckResult as IdentityPreCheckResult | null | undefined) ?? null
  const aiVerification = preCheckTyped?.aiVerification ?? null
  const autoRejected = isApplicationAutoRejected(app)
  const autoApproved = isApplicationAutoApproved(app)
  const canOverrideAiDecision =
    Boolean(aiVerification?.autoApplied || preCheckTyped?.faceComparison?.autoRejected) &&
    (app.status === 'APPROVED' || app.status === 'REJECTED')

  return {
    id: app.id,
    status: app.status,
    isAutoRejected: autoRejected,
    isAutoApproved: autoApproved,
    canOverrideAiDecision,
    attemptNumber: app.attemptNumber,
    submittedAt: app.submittedAt,
    infoRequestMessage: app.infoRequestMessage ?? null,
    preCheckResult: preCheckTyped,
    aiVerification,
    decisions: mapDecisions(app),
    applicant: {
      userId: userDoc.id,
      fullName: userDoc.fullName,
      displayName: userDoc.displayName,
      email: userDoc.email,
      phone: userDoc.phone,
      accountStatus: userDoc.accountStatus,
      emailVerified: Boolean(userDoc.emailVerifiedAt),
      phoneVerified: Boolean(userDoc.phoneVerifiedAt),
      cnicNumber: app.cnicNumber,
      dateOfBirth: app.dateOfBirth.slice(0, 10),
      address: app.address,
      city: app.city ?? userDoc.city ?? '',
    },
    documents: {
      cnicFrontFileId: pickFileId('CNIC_FRONT'),
      cnicBackFileId: pickFileId('CNIC_BACK'),
      selfieFileId: pickFileId('SELFIE'),
    },
    passkeys: passkeysRes.docs.map(toWebAuthnCredentialDto),
    previousAttempts,
  }
}

export async function reviewVerificationApplication(
  actor: Actor,
  applicationId: number,
  rawInput: unknown,
): Promise<AdminVerificationDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminRateLimit(admin.userId, 'review')

  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    throw new NotFoundError('Verification application not found.')
  }
  const input = reviewApplicationActionSchema.parse(rawInput)
  const payload = await getPayloadClient()

  let emailNotification: { to: string; subject: string; text: string } | null = null

  await withPayloadTransaction(payload, async (req) => {
    const app = await payload
      .findByID({
        collection: 'verification-applications',
        id: applicationId,
        depth: 0,
        overrideAccess: true,
        req,
      })
      .catch(() => null)

    if (!app) {
      throw new NotFoundError('Verification application not found.')
    }

    const userId = getRelId(app.user)
    if (!userId) {
      throw new NotFoundError('Applicant user not found.')
    }
    const userDoc = await payload
      .findByID({
        collection: 'users',
        id: userId,
        overrideAccess: true,
        req,
      })
      .catch(() => null)
    if (!userDoc) {
      throw new NotFoundError('Applicant user not found.')
    }

    const existingDecisions = (Array.isArray(app.decisions) ? app.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))

    const nowIso = new Date().toISOString()

    if (input.action === 'START_REVIEW') {
      if (app.status !== 'SUBMITTED') {
        throw new ConflictError('Only SUBMITTED applications can be moved to UNDER_REVIEW.')
      }
      await payload.update({
        collection: 'verification-applications',
        id: app.id,
        overrideAccess: true,
        req,
        data: {
          status: 'UNDER_REVIEW',
          decisions: [
            ...existingDecisions,
            {
              decision: 'UNDER_REVIEW',
              reason: 'Review started by administrator.',
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })
      if (userDoc.accountStatus !== 'SUSPENDED' && userDoc.accountStatus !== 'UNDER_REVIEW') {
        await payload.update({
          collection: 'users',
          id: userDoc.id,
          overrideAccess: true,
          req,
          data: { accountStatus: 'UNDER_REVIEW' },
        })
      }
      return
    }

    if (input.action === 'OVERRIDE_APPROVE' || input.action === 'OVERRIDE_REJECT') {
      const currentPreCheck =
        (app.preCheckResult as IdentityPreCheckResult | null | undefined) ?? null
      const currentAi = currentPreCheck?.aiVerification ?? null
      const wasAiDecided =
        Boolean(currentAi?.autoApplied) || Boolean(currentPreCheck?.faceComparison?.autoRejected)

      if (!wasAiDecided || (app.status !== 'APPROVED' && app.status !== 'REJECTED')) {
        throw new ConflictError(
          'Override is only available for applications that received an automated AI decision.',
        )
      }

      const nextAppStatus: VerificationApplication['status'] =
        input.action === 'OVERRIDE_APPROVE' ? 'APPROVED' : 'REJECTED'

      const updatedAi: AiVerificationAuditRecord | undefined = currentAi
        ? {
            ...currentAi,
            override: {
              overriddenById: admin.userId,
              overriddenByLabel: `${admin.displayName} (${admin.email})`,
              overriddenAt: nowIso,
              previousStatus: app.status,
              newStatus: nextAppStatus,
              reason: input.reason,
            },
          }
        : undefined

      const updatedPreCheck = currentPreCheck
        ? {
            ...currentPreCheck,
            aiVerification: updatedAi,
          }
        : undefined

      await payload.update({
        collection: 'verification-applications',
        id: app.id,
        overrideAccess: true,
        req,
        data: {
          status: nextAppStatus,
          preCheckResult: updatedPreCheck as unknown as Record<string, unknown> | undefined,
          decisions: [
            ...existingDecisions,
            {
              decision: nextAppStatus,
              reason: `[Admin Override] ${input.reason}`,
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })

      if (userDoc.accountStatus !== 'SUSPENDED') {
        await payload.update({
          collection: 'users',
          id: userDoc.id,
          overrideAccess: true,
          req,
          data:
            nextAppStatus === 'APPROVED'
              ? { accountStatus: 'VERIFIED', verifiedAt: nowIso }
              : { accountStatus: 'REJECTED' },
        })
      }

      emailNotification = {
        to: userDoc.email,
        subject:
          nextAppStatus === 'APPROVED'
            ? 'Your SLX identity verification is approved'
            : 'Update on your SLX identity verification',
        text:
          nextAppStatus === 'APPROVED'
            ? `Hello ${userDoc.displayName},\n\nAn administrator has reviewed and approved your identity verification application (#${app.attemptNumber}). Your account is now VERIFIED.`
            : `Hello ${userDoc.displayName},\n\nAn administrator has reviewed your identity verification application (#${app.attemptNumber}) and rejected it.\n\nReason: ${input.reason}`,
      }
      return
    }

    if (app.status !== 'SUBMITTED' && app.status !== 'UNDER_REVIEW') {
      throw new ConflictError(
        'This application has already received a final decision and cannot be modified.',
      )
    }

    if (input.action === 'APPROVE') {
      await payload.update({
        collection: 'verification-applications',
        id: app.id,
        overrideAccess: true,
        req,
        data: {
          status: 'APPROVED',
          decisions: [
            ...existingDecisions,
            {
              decision: 'APPROVED',
              reason: 'Identity verification approved.',
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })

      if (userDoc.accountStatus !== 'SUSPENDED') {
        await payload.update({
          collection: 'users',
          id: userDoc.id,
          overrideAccess: true,
          req,
          data: {
            accountStatus: 'VERIFIED',
            verifiedAt: nowIso,
          },
        })
      }

      emailNotification = {
        to: userDoc.email,
        subject: 'Your SLX identity verification is approved',
        text: `Hello ${userDoc.displayName},\n\nYour identity verification application (#${app.attemptNumber}) has been approved. Your account is now VERIFIED.`,
      }
      return
    }

    if (input.action === 'REJECT') {
      await payload.update({
        collection: 'verification-applications',
        id: app.id,
        overrideAccess: true,
        req,
        data: {
          status: 'REJECTED',
          decisions: [
            ...existingDecisions,
            {
              decision: 'REJECTED',
              reason: input.reason,
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })

      if (userDoc.accountStatus !== 'SUSPENDED') {
        await payload.update({
          collection: 'users',
          id: userDoc.id,
          overrideAccess: true,
          req,
          data: { accountStatus: 'REJECTED' },
        })
      }

      emailNotification = {
        to: userDoc.email,
        subject: 'Update on your SLX identity verification',
        text: `Hello ${userDoc.displayName},\n\nYour identity verification application (#${app.attemptNumber}) was rejected.\nReason: ${input.reason}\n\nYou may submit a new attempt from your dashboard.`,
      }
      return
    }

    if (input.action === 'REQUEST_MORE_INFO') {
      await payload.update({
        collection: 'verification-applications',
        id: app.id,
        overrideAccess: true,
        req,
        data: {
          status: 'MORE_INFO_REQUIRED',
          infoRequestMessage: input.message,
          decisions: [
            ...existingDecisions,
            {
              decision: 'MORE_INFO_REQUIRED',
              reason: input.message,
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })

      if (userDoc.accountStatus !== 'SUSPENDED') {
        await payload.update({
          collection: 'users',
          id: userDoc.id,
          overrideAccess: true,
          req,
          data: { accountStatus: 'MORE_INFO_REQUIRED' },
        })
      }

      emailNotification = {
        to: userDoc.email,
        subject: 'Additional information requested for your SLX verification',
        text: `Hello ${userDoc.displayName},\n\nAn administrator requested additional information for application #${app.attemptNumber}:\n${input.message}\n\nPlease update and resubmit from your dashboard.`,
      }
    }
  })

  if (emailNotification) {
    await emailProvider.send(emailNotification)
  }

  return getVerificationApplicationDetail(actor, applicationId)
}

export async function listAdminUsers(
  actor: Actor,
  rawQuery: unknown = {},
): Promise<PaginatedResult<AdminUserListItemDto>> {
  assertAdmin(actor)
  const query = adminUserListQuerySchema.parse(rawQuery)
  const payload = await getPayloadClient()

  const conditions: Where[] = []
  if (query.status !== 'ALL') {
    conditions.push({ accountStatus: { equals: query.status } })
  }
  if (query.role !== 'ALL') {
    conditions.push({ role: { equals: query.role } })
  }
  if (query.search) {
    conditions.push({
      or: [
        { fullName: { contains: query.search } },
        { displayName: { contains: query.search } },
        { email: { contains: query.search } },
      ],
    })
  }

  const where: Where | undefined =
    conditions.length === 0 ? undefined : conditions.length === 1 ? conditions[0] : { and: conditions }

  const sortMap = {
    newest: '-createdAt',
    oldest: 'createdAt',
    name: 'fullName',
  } as const

  const res = await payload.find({
    collection: 'users',
    where,
    sort: sortMap[query.sort],
    page: query.page,
    limit: query.limit,
    overrideAccess: true,
  })

  const items: AdminUserListItemDto[] = res.docs.map((u) => ({
    id: u.id,
    fullName: u.fullName,
    displayName: u.displayName,
    email: u.email,
    phone: u.phone,
    role: u.role,
    accountStatus: u.accountStatus,
    createdAt: u.createdAt,
  }))

  return {
    items,
    page: res.page ?? query.page,
    limit: res.limit,
    totalDocs: res.totalDocs,
    totalPages: Math.max(1, res.totalPages),
  }
}

export async function getAdminUserDetail(
  actor: Actor,
  userId: number,
): Promise<AdminUserDetailDto> {
  assertAdmin(actor)
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new NotFoundError('User not found.')
  }

  const payload = await getPayloadClient()
  const user = await payload
    .findByID({ collection: 'users', id: userId, overrideAccess: true })
    .catch(() => null)

  if (!user) {
    throw new NotFoundError('User not found.')
  }

  const appsRes = await payload.find({
    collection: 'verification-applications',
    where: { user: { equals: user.id } },
    sort: '-attemptNumber',
    limit: 50,
    overrideAccess: true,
  })

  return {
    id: user.id,
    fullName: user.fullName,
    displayName: user.displayName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    accountStatus: user.accountStatus,
    emailVerifiedAt: user.emailVerifiedAt ?? null,
    phoneVerifiedAt: user.phoneVerifiedAt ?? null,
    verifiedAt: user.verifiedAt ?? null,
    suspensionReason: user.suspensionReason ?? null,
    city: user.city ?? null,
    createdAt: user.createdAt,
    applications: appsRes.docs.map((a) => ({
      id: a.id,
      attemptNumber: a.attemptNumber,
      status: a.status,
      submittedAt: a.submittedAt,
      decisionsCount: Array.isArray(a.decisions) ? a.decisions.length : 0,
    })),
  }
}

export async function suspendUser(
  actor: Actor,
  targetUserId: number,
  rawInput: unknown,
): Promise<AdminUserDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminRateLimit(admin.userId, 'suspend')

  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    throw new NotFoundError('User not found.')
  }
  if (targetUserId === admin.userId) {
    throw new ForbiddenError('You cannot suspend your own administrator account.')
  }

  const input = suspendUserSchema.parse(rawInput)
  const payload = await getPayloadClient()

  await withPayloadTransaction(payload, async (req) => {
    const target = await payload
      .findByID({ collection: 'users', id: targetUserId, overrideAccess: true, req })
      .catch(() => null)

    if (!target) {
      throw new NotFoundError('User not found.')
    }
    if (target.role === 'ADMIN') {
      throw new ForbiddenError('Administrator accounts cannot be suspended.')
    }
    if (target.accountStatus === 'SUSPENDED') {
      throw new ConflictError('User is already suspended.')
    }

    await payload.update({
      collection: 'users',
      id: target.id,
      overrideAccess: true,
      req,
      data: {
        accountStatus: 'SUSPENDED',
        suspensionReason: input.reason,
      },
    })

    await revokeAllUserSessions(target.id, req)
  })

  return getAdminUserDetail(actor, targetUserId)
}

function deriveRestoredAccountStatus(
  user: User,
  latestApp: VerificationApplication | undefined,
): AccountStatus {
  if (user.verifiedAt || latestApp?.status === 'APPROVED') {
    return 'VERIFIED'
  }
  if (!latestApp) {
    return 'PENDING'
  }
  if (latestApp.status === 'SUBMITTED' || latestApp.status === 'UNDER_REVIEW') {
    return 'UNDER_REVIEW'
  }
  if (latestApp.status === 'MORE_INFO_REQUIRED') {
    return 'MORE_INFO_REQUIRED'
  }
  if (latestApp.status === 'REJECTED') {
    return 'REJECTED'
  }
  return 'PENDING'
}

export async function reactivateUser(
  actor: Actor,
  targetUserId: number,
): Promise<AdminUserDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminRateLimit(admin.userId, 'reactivate')

  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    throw new NotFoundError('User not found.')
  }

  const payload = await getPayloadClient()

  await withPayloadTransaction(payload, async (req) => {
    const target = await payload
      .findByID({ collection: 'users', id: targetUserId, overrideAccess: true, req })
      .catch(() => null)

    if (!target) {
      throw new NotFoundError('User not found.')
    }
    if (target.accountStatus !== 'SUSPENDED') {
      throw new ConflictError('Only suspended accounts can be reactivated.')
    }

    const appsRes = await payload.find({
      collection: 'verification-applications',
      where: { user: { equals: target.id } },
      sort: '-attemptNumber',
      limit: 1,
      overrideAccess: true,
      req,
    })

    const restoredStatus = deriveRestoredAccountStatus(target, appsRes.docs[0])

    await payload.update({
      collection: 'users',
      id: target.id,
      overrideAccess: true,
      req,
      data: {
        accountStatus: restoredStatus,
        suspensionReason: null,
      },
    })
  })

  return getAdminUserDetail(actor, targetUserId)
}
