import { getSessionTokenFromNextCookies } from '../security/cookies'
import {
  anonymousActor,
  assertAdmin,
  assertAuthenticated,
  assertVerified,
  type AccountStatus,
  type Actor,
  type AuthenticatedActor,
  type UserRole,
} from './actor'
import { toUserSelfDto, type UserSelfDto } from './dto'
import { resolveSessionUser, userToActor } from './session'

/**
 * Resolve the current request's Actor from the HttpOnly opaque session cookie.
 */
export async function getCurrentActor(): Promise<Actor> {
  const rawToken = await getSessionTokenFromNextCookies()
  if (!rawToken) return anonymousActor
  const user = await resolveSessionUser(rawToken)
  if (!user) return anonymousActor
  return userToActor(user)
}

export async function getCurrentUserSelf(): Promise<UserSelfDto | null> {
  const rawToken = await getSessionTokenFromNextCookies()
  if (!rawToken) return null
  const user = await resolveSessionUser(rawToken)
  if (!user) return null
  return toUserSelfDto(user)
}

export async function requireUser(): Promise<AuthenticatedActor> {
  const actor = await getCurrentActor()
  return assertAuthenticated(actor)
}

export async function requireVerified(): Promise<AuthenticatedActor> {
  const actor = await getCurrentActor()
  return assertVerified(actor)
}

export async function requireAdmin(): Promise<Extract<AuthenticatedActor, { kind: 'admin' }>> {
  const actor = await getCurrentActor()
  return assertAdmin(actor)
}

export function getPostLoginRedirect(user: {
  role: UserRole
  accountStatus: AccountStatus
  emailVerified: boolean
  phoneVerified: boolean
}): string {
  if (user.accountStatus === 'SUSPENDED') {
    return '/auth/status?suspended=1'
  }
  if (user.role === 'ADMIN' && user.accountStatus === 'VERIFIED') {
    return '/admin'
  }
  if (user.accountStatus === 'PENDING') {
    if (!user.emailVerified) return '/auth/verify-email'
    if (!user.phoneVerified) return '/auth/verify-phone'
    return '/dashboard/verification'
  }
  if (
    user.accountStatus === 'UNDER_REVIEW' ||
    user.accountStatus === 'MORE_INFO_REQUIRED' ||
    user.accountStatus === 'REJECTED'
  ) {
    return '/dashboard/verification'
  }
  return '/dashboard'
}
