import type { PayloadRequest } from 'payload'
import type { User } from '@/payload-types'
import { resolveSessionUserWithPayload } from '../security/session-lookup'
import { generateOpaqueToken, hashSecretToken } from '../security/tokens'
import { anonymousActor, type Actor } from './actor'
import { getPayloadClient } from './payload-client'

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface SessionMeta {
  ip?: string
  userAgent?: string
}

export function userToActor(user: User): Actor {
  if (user.role === 'ADMIN') {
    return {
      kind: 'admin',
      userId: user.id,
      role: 'ADMIN',
      accountStatus: user.accountStatus,
      email: user.email,
      displayName: user.displayName,
    }
  }

  return {
    kind: 'user',
    userId: user.id,
    role: 'USER',
    accountStatus: user.accountStatus,
    email: user.email,
    displayName: user.displayName,
  }
}

export async function createSession(
  userId: number,
  meta: SessionMeta = {},
): Promise<{ rawToken: string; expiresAt: Date; sessionId: number }> {
  const payload = await getPayloadClient()
  const rawToken = generateOpaqueToken(32)
  const tokenHash = hashSecretToken(rawToken, 'session')
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)

  const session = await payload.create({
    collection: 'sessions',
    overrideAccess: true,
    data: {
      user: userId,
      tokenHash,
      expiresAt: expiresAt.toISOString(),
      ip: meta.ip?.slice(0, 128),
      userAgent: meta.userAgent?.slice(0, 512),
    },
  })

  return { rawToken, expiresAt, sessionId: session.id }
}

export { resolveSessionUserWithPayload }

export async function resolveSessionUser(rawToken: string | null | undefined): Promise<User | null> {
  if (!rawToken) return null
  const payload = await getPayloadClient()
  return resolveSessionUserWithPayload(payload, rawToken)
}

export async function resolveSessionActor(rawToken: string | null | undefined): Promise<Actor> {
  const user = await resolveSessionUser(rawToken)
  if (!user) return anonymousActor
  return userToActor(user)
}

export async function revokeSessionByToken(rawToken: string | null | undefined): Promise<void> {
  if (!rawToken) return
  const payload = await getPayloadClient()
  const tokenHash = hashSecretToken(rawToken, 'session')
  const found = await payload.find({
    collection: 'sessions',
    where: {
      and: [{ tokenHash: { equals: tokenHash } }, { revokedAt: { exists: false } }],
    },
    limit: 1,
    overrideAccess: true,
  })
  const session = found.docs[0]
  if (!session) return
  await payload.update({
    collection: 'sessions',
    id: session.id,
    overrideAccess: true,
    data: { revokedAt: new Date().toISOString() },
  })
}

export async function findSessionIdByRawToken(rawToken?: string | null): Promise<number | null> {
  if (!rawToken) return null
  const payload = await getPayloadClient()
  const tokenHash = hashSecretToken(rawToken, 'session')
  const nowIso = new Date().toISOString()
  const found = await payload.find({
    collection: 'sessions',
    where: {
      and: [
        { tokenHash: { equals: tokenHash } },
        { revokedAt: { exists: false } },
        { expiresAt: { greater_than: nowIso } },
      ],
    },
    limit: 1,
    overrideAccess: true,
  })
  return found.docs[0]?.id ?? null
}

export async function revokeOtherUserSessions(
  userId: number,
  excludeSessionId?: number | null,
  req?: PayloadRequest,
): Promise<number> {
  const payload = await getPayloadClient()
  const nowIso = new Date().toISOString()
  let revokedCount = 0

  while (true) {
    const active = await payload.find({
      collection: 'sessions',
      where: {
        and: [
          { user: { equals: userId } },
          { revokedAt: { exists: false } },
          ...(excludeSessionId ? [{ id: { not_equals: excludeSessionId } }] : []),
        ],
      },
      limit: 50,
      overrideAccess: true,
      req,
    })

    if (active.docs.length === 0) break

    for (const session of active.docs) {
      await payload.update({
        collection: 'sessions',
        id: session.id,
        overrideAccess: true,
        req,
        data: { revokedAt: nowIso },
      })
      revokedCount += 1
    }

    if (!active.hasNextPage) break
  }

  return revokedCount
}

export async function revokeAllUserSessions(
  userId: number,
  req?: PayloadRequest,
): Promise<number> {
  const payload = await getPayloadClient()
  const nowIso = new Date().toISOString()
  let revokedCount = 0

  while (true) {
    const active = await payload.find({
      collection: 'sessions',
      where: {
        and: [{ user: { equals: userId } }, { revokedAt: { exists: false } }],
      },
      limit: 50,
      overrideAccess: true,
      req,
    })

    if (active.docs.length === 0) break

    for (const session of active.docs) {
      await payload.update({
        collection: 'sessions',
        id: session.id,
        overrideAccess: true,
        req,
        data: { revokedAt: nowIso },
      })
      revokedCount += 1
    }

    if (!active.hasNextPage) break
  }

  return revokedCount
}
