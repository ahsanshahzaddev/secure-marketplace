import type { Payload } from 'payload'
import type { User } from '@/payload-types'
import { hashSecretToken } from './tokens'

/**
 * Resolve an active, non-revoked, non-expired session using a provided Payload instance.
 * Automatically invalidates sessions belonging to SUSPENDED users.
 * Isolated from payload-client.ts so collections/Users.ts can import it without circular deps.
 */
export async function resolveSessionUserWithPayload(
  payload: Payload,
  rawToken: string | null | undefined,
): Promise<User | null> {
  if (!rawToken || rawToken.length < 16) {
    return null
  }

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
    depth: 1,
    limit: 1,
    overrideAccess: true,
  })

  const session = found.docs[0]
  if (!session) {
    return null
  }

  const user =
    typeof session.user === 'object' && session.user !== null
      ? session.user
      : await payload
          .findByID({
            collection: 'users',
            id: session.user,
            overrideAccess: true,
          })
          .catch(() => null)

  if (!user) {
    return null
  }

  if (user.accountStatus === 'SUSPENDED') {
    await payload.update({
      collection: 'sessions',
      id: session.id,
      overrideAccess: true,
      data: { revokedAt: nowIso },
    })
    return null
  }

  return user
}
