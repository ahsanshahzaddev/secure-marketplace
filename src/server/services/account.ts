import {
  changePasswordSchema,
  updateProfileSchema,
} from '@/lib/validation/profile'
import { hashPassword, verifyPassword } from '../security/argon2'
import { defaultRateLimitStore } from '../security/rate-limit'
import { assertAuthenticated, assertVerified, type Actor } from './actor'
import { toUserSelfDto, type UserSelfDto } from './dto'
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from './errors'
import { markFilesSuperseded } from './files'
import { getPayloadClient } from './payload-client'
import {
  findSessionIdByRawToken,
  revokeOtherUserSessions,
} from './session'

export interface UserSessionDto {
  id: number
  isCurrent: boolean
  userAgent: string | null
  ip: string | null
  createdAt: string
  expiresAt: string
}

export interface UserDashboardActivityItem {
  id: string
  category: 'verification' | 'listing'
  title: string
  detail: string
  timestamp: string
  href: string
}

export interface UserDashboardSummaryDto {
  listingCounts: {
    total: number
    draft: number
    pending: number
    underReview: number
    approvedActive: number
    approvedSold: number
    rejected: number
    removed: number
  }
  recentActivity: UserDashboardActivityItem[]
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

function assertNotSuspended(actor: Actor) {
  const authed = assertAuthenticated(actor)
  if (authed.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Suspended accounts cannot perform this action.')
  }
  return authed
}

/**
 * Update allow-listed public profile fields for the currently verified user.
 * Protected fields (email, phone, fullName, role, accountStatus, verifiedAt)
 * are rejected by updateProfileSchema.strict().
 */
export async function updateOwnProfile(
  actor: Actor,
  rawInput: unknown,
): Promise<UserSelfDto> {
  const authed = assertVerified(actor)

  const parsed = updateProfileSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid profile update payload')
  }

  const input = parsed.data
  const payload = await getPayloadClient()

  const currentUser = await payload
    .findByID({
      collection: 'users',
      id: authed.userId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!currentUser) {
    throw new NotFoundError('User account not found.')
  }

  const previousAvatarId = getRelId(currentUser.avatar)
  let nextAvatarId: number | null | undefined = undefined

  if (input.avatarFileId !== undefined) {
    if (input.avatarFileId === null) {
      nextAvatarId = null
    } else {
      const fileDoc = await payload
        .findByID({
          collection: 'stored-files',
          id: input.avatarFileId,
          depth: 0,
          overrideAccess: true,
        })
        .catch(() => null)

      if (!fileDoc || fileDoc.supersededAt) {
        throw new ValidationError('Avatar file is missing or no longer active.')
      }

      if (getRelId(fileDoc.owner) !== authed.userId) {
        throw new ForbiddenError('You cannot attach a file owned by another user.')
      }

      if (fileDoc.kind !== 'AVATAR') {
        throw new ValidationError('Selected file is not an avatar upload.')
      }

      nextAvatarId = fileDoc.id
    }
  }

  const updateData: Record<string, unknown> = {}
  if (input.displayName !== undefined) updateData.displayName = input.displayName
  if (input.bio !== undefined) updateData.bio = input.bio
  if (input.city !== undefined) updateData.city = input.city
  if (input.showCity !== undefined) updateData.showCity = input.showCity
  if (nextAvatarId !== undefined) updateData.avatar = nextAvatarId

  const updated = await payload.update({
    collection: 'users',
    id: authed.userId,
    overrideAccess: true,
    data: updateData,
  })

  if (
    previousAvatarId &&
    nextAvatarId !== undefined &&
    previousAvatarId !== nextAvatarId
  ) {
    await markFilesSuperseded([previousAvatarId])
  }

  return toUserSelfDto(updated)
}

/**
 * Verify current Argon2id password, hash replacement password with Argon2id,
 * and revoke all other active database sessions while preserving the current session.
 */
export async function changeOwnPassword(
  actor: Actor,
  currentRawSessionToken: string | null,
  rawInput: unknown,
): Promise<{ changed: true; revokedOtherSessions: number }> {
  const authed = assertNotSuspended(actor)

  const rateLimit = await defaultRateLimitStore.consume(
    `account:pw-change:${authed.userId}`,
    {
      limit: 5,
      windowMs: 15 * 60_000,
    },
  )
  if (!rateLimit.allowed) {
    throw new RateLimitError(rateLimit.retryAfterSeconds)
  }

  const parsed = changePasswordSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid password input')
  }

  const input = parsed.data
  const payload = await getPayloadClient()
  const user = await payload
    .findByID({
      collection: 'users',
      id: authed.userId,
      depth: 0,
      overrideAccess: true,
      showHiddenFields: true,
    })
    .catch(() => null)

  if (!user || !user.passwordHash) {
    throw new AuthError('Password authentication is not configured for this account.')
  }

  const matches = await verifyPassword(user.passwordHash, input.currentPassword)
  if (!matches) {
    throw new AuthError('Current password is incorrect.')
  }

  const newPasswordHash = await hashPassword(input.newPassword)

  await payload.update({
    collection: 'users',
    id: authed.userId,
    overrideAccess: true,
    data: {
      passwordHash: newPasswordHash,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  })

  const currentSessionId = await findSessionIdByRawToken(currentRawSessionToken)
  const revokedOtherSessions = await revokeOtherUserSessions(authed.userId, currentSessionId)

  return {
    changed: true,
    revokedOtherSessions,
  }
}

export async function listOwnSessions(
  actor: Actor,
  currentRawSessionToken: string | null,
): Promise<UserSessionDto[]> {
  const authed = assertNotSuspended(actor)
  const payload = await getPayloadClient()
  const nowIso = new Date().toISOString()

  const [sessionsRes, currentSessionId] = await Promise.all([
    payload.find({
      collection: 'sessions',
      where: {
        and: [
          { user: { equals: authed.userId } },
          { revokedAt: { exists: false } },
          { expiresAt: { greater_than: nowIso } },
        ],
      },
      sort: '-createdAt',
      limit: 50,
      overrideAccess: true,
    }),
    findSessionIdByRawToken(currentRawSessionToken),
  ])

  return sessionsRes.docs.map((session) => ({
    id: session.id,
    isCurrent: currentSessionId !== null && session.id === currentSessionId,
    userAgent: session.userAgent ?? null,
    ip: session.ip ?? null,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
  }))
}

export async function revokeOwnSession(
  actor: Actor,
  sessionId: number,
  currentRawSessionToken: string | null,
): Promise<{ revokedId: number; revokedCurrentSession: boolean }> {
  const authed = assertNotSuspended(actor)
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
    throw new NotFoundError('Session not found.')
  }

  const payload = await getPayloadClient()
  const session = await payload
    .findByID({
      collection: 'sessions',
      id: sessionId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!session || getRelId(session.user) !== authed.userId) {
    throw new NotFoundError('Session not found.')
  }

  if (!session.revokedAt) {
    await payload.update({
      collection: 'sessions',
      id: session.id,
      overrideAccess: true,
      data: { revokedAt: new Date().toISOString() },
    })
  }

  const currentSessionId = await findSessionIdByRawToken(currentRawSessionToken)

  return {
    revokedId: session.id,
    revokedCurrentSession: currentSessionId !== null && session.id === currentSessionId,
  }
}

/**
 * Remove a registered passkey owned by the current user, provided at least
 * one usable authentication method (Argon2id password or another passkey) remains.
 */
export async function removeOwnPasskey(
  actor: Actor,
  credentialRecordId: number,
): Promise<{ deletedId: number }> {
  const authed = assertNotSuspended(actor)
  if (!Number.isSafeInteger(credentialRecordId) || credentialRecordId <= 0) {
    throw new NotFoundError('Passkey not found.')
  }

  const payload = await getPayloadClient()
  const targetCred = await payload
    .findByID({
      collection: 'webauthn-credentials',
      id: credentialRecordId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!targetCred || getRelId(targetCred.user) !== authed.userId) {
    throw new NotFoundError('Passkey not found.')
  }

  const [user, allCreds] = await Promise.all([
    payload.findByID({
      collection: 'users',
      id: authed.userId,
      depth: 0,
      overrideAccess: true,
      showHiddenFields: true,
    }),
    payload.find({
      collection: 'webauthn-credentials',
      where: { user: { equals: authed.userId } },
      limit: 50,
      overrideAccess: true,
    }),
  ])

  const hasUsablePassword =
    typeof user.passwordHash === 'string' && user.passwordHash.startsWith('$argon2')
  const remainingPasskeys = allCreds.docs.filter((doc) => doc.id !== targetCred.id).length

  if (!hasUsablePassword && remainingPasskeys < 1) {
    throw new ConflictError(
      'You cannot remove your only authentication method. Keep at least one passkey or password active.',
    )
  }

  await payload.delete({
    collection: 'webauthn-credentials',
    id: targetCred.id,
    overrideAccess: true,
  })

  return { deletedId: targetCred.id }
}

/**
 * Compute real seller listing counts and recent real account activity for `/dashboard`.
 */
export async function getUserDashboardSummary(actor: Actor): Promise<UserDashboardSummaryDto> {
  const authed = assertNotSuspended(actor)
  const payload = await getPayloadClient()

  const [listingsRes, verificationsRes] = await Promise.all([
    payload.find({
      collection: 'listings',
      where: { seller: { equals: authed.userId } },
      sort: '-updatedAt',
      limit: 200,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'verification-applications',
      where: { user: { equals: authed.userId } },
      sort: '-updatedAt',
      limit: 10,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const listingCounts = {
    total: listingsRes.docs.length,
    draft: 0,
    pending: 0,
    underReview: 0,
    approvedActive: 0,
    approvedSold: 0,
    rejected: 0,
    removed: 0,
  }

  const recentActivity: UserDashboardActivityItem[] = []

  for (const doc of listingsRes.docs) {
    switch (doc.status) {
      case 'DRAFT':
        listingCounts.draft += 1
        break
      case 'PENDING':
        listingCounts.pending += 1
        break
      case 'UNDER_REVIEW':
        listingCounts.underReview += 1
        break
      case 'APPROVED':
        if (doc.availability === 'SOLD') listingCounts.approvedSold += 1
        else listingCounts.approvedActive += 1
        break
      case 'REJECTED':
        listingCounts.rejected += 1
        break
      case 'REMOVED':
        listingCounts.removed += 1
        break
    }

    if (recentActivity.length < 10) {
      let detail = `Status: ${doc.status.replace('_', ' ')}`
      if (doc.status === 'APPROVED') {
        detail =
          doc.availability === 'SOLD'
            ? 'Marked as sold'
            : 'Approved and live in the public marketplace'
      } else if (doc.status === 'PENDING' || doc.status === 'UNDER_REVIEW') {
        detail = 'Submitted for admin listing & ownership review'
      } else if (doc.status === 'REJECTED') {
        detail = 'Requires updates before resubmitting'
      }

      recentActivity.push({
        id: `listing-${doc.id}`,
        category: 'listing',
        title: doc.title,
        detail,
        timestamp: doc.updatedAt,
        href: `/dashboard/listings/${doc.id}/edit`,
      })
    }
  }

  for (const app of verificationsRes.docs.slice(0, 3)) {
    recentActivity.push({
      id: `verification-${app.id}`,
      category: 'verification',
      title: `Identity application (${app.status.replace('_', ' ')})`,
      detail:
        app.status === 'APPROVED'
          ? 'Identity verification approved'
          : app.status === 'MORE_INFO_REQUIRED'
            ? 'Additional information requested by reviewer'
            : app.status === 'REJECTED'
              ? 'Application rejected — see feedback on Verification page'
              : 'Submitted for admin identity review',
      timestamp: app.updatedAt,
      href: '/dashboard/verification',
    })
  }

  recentActivity.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  )

  return {
    listingCounts,
    recentActivity: recentActivity.slice(0, 6),
  }
}
