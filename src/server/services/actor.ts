import { AuthError, ForbiddenError } from './errors'

export type UserRole = 'USER' | 'ADMIN'

export type AccountStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'MORE_INFO_REQUIRED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'SUSPENDED'

export type AuthenticatedActor =
  | {
      kind: 'user'
      userId: number
      role: 'USER'
      accountStatus: AccountStatus
      email: string
      displayName: string
    }
  | {
      kind: 'admin'
      userId: number
      role: 'ADMIN'
      accountStatus: AccountStatus
      email: string
      displayName: string
    }

export type Actor = { kind: 'anonymous' } | AuthenticatedActor

export const anonymousActor: Actor = { kind: 'anonymous' }

export function assertAuthenticated(actor: Actor): AuthenticatedActor {
  if (actor.kind === 'anonymous') {
    throw new AuthError('You must be signed in to continue.')
  }
  if (actor.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended.')
  }
  return actor
}

export function assertAdmin(actor: Actor): Extract<AuthenticatedActor, { kind: 'admin' }> {
  const authed = assertAuthenticated(actor)
  if (authed.kind !== 'admin' || authed.role !== 'ADMIN') {
    throw new ForbiddenError('Administrator access is required.')
  }
  return authed
}

export function assertVerified(actor: Actor): AuthenticatedActor {
  const authed = assertAuthenticated(actor)
  if (authed.kind === 'admin') {
    return authed
  }
  if (authed.accountStatus !== 'VERIFIED') {
    throw new ForbiddenError('Complete identity verification to access this feature.')
  }
  return authed
}

export function assertOwner(
  actor: Actor,
  ownerId: number,
  options: { allowAdmin?: boolean } = {},
): AuthenticatedActor {
  const authed = assertAuthenticated(actor)
  if (authed.userId === ownerId) {
    return authed
  }
  if (options.allowAdmin && authed.kind === 'admin') {
    return authed
  }
  throw new ForbiddenError('You do not own this resource.')
}
