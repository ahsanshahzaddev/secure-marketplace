import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import {
  webauthnRegisterVerifySchema,
} from '@/lib/validation/verification'
import type { WebauthnCredential } from '@/payload-types'
import { env } from '../env'
import { defaultRateLimitStore } from '../security/rate-limit'
import { generateOpaqueToken, hashSecretToken } from '../security/tokens'
import { assertAuthenticated, type Actor } from './actor'
import { ConflictError, RateLimitError, ValidationError } from './errors'
import { getPayloadClient } from './payload-client'

const WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000 // 5 minutes

export interface WebAuthnCredentialDto {
  id: number
  credentialId: string
  deviceLabel: string
  createdAt: string
}

export function toWebAuthnCredentialDto(doc: WebauthnCredential): WebAuthnCredentialDto {
  return {
    id: doc.id,
    credentialId: doc.credentialId,
    deviceLabel: doc.deviceLabel || 'Passkey device',
    createdAt: doc.createdAt,
  }
}

export function getWebAuthnRpConfig() {
  const appUrl = new URL(env.APP_URL)
  return {
    rpName: 'SecureMarket',
    rpID: appUrl.hostname,
    expectedOrigin: appUrl.origin,
  }
}

export async function listUserPasskeys(actor: Actor): Promise<WebAuthnCredentialDto[]> {
  const authed = assertAuthenticated(actor)
  const payload = await getPayloadClient()
  const found = await payload.find({
    collection: 'webauthn-credentials',
    where: { user: { equals: authed.userId } },
    sort: '-createdAt',
    limit: 20,
    overrideAccess: true,
  })
  return found.docs.map(toWebAuthnCredentialDto)
}

export async function generatePasskeyRegistrationOptions(actor: Actor) {
  const authed = assertAuthenticated(actor)
  const rate = await defaultRateLimitStore.consume(`webauthn-opts:${authed.userId}`, {
    limit: 20,
    windowMs: 10 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const payload = await getPayloadClient()
  const existing = await payload.find({
    collection: 'webauthn-credentials',
    where: { user: { equals: authed.userId } },
    limit: 20,
    overrideAccess: true,
  })

  const { rpName, rpID } = getWebAuthnRpConfig()
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: authed.email,
    userID: new TextEncoder().encode(String(authed.userId)),
    userDisplayName: authed.displayName,
    timeout: 60_000,
    attestationType: 'none',
    excludeCredentials: existing.docs.map((cred) => ({
      id: cred.credentialId,
      transports: Array.isArray(cred.transports)
        ? (cred.transports as Array<'ble' | 'cable' | 'hybrid' | 'internal' | 'nfc' | 'smart-card' | 'usb'>)
        : undefined,
    })),
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required',
    },
  })

  const challengeToken = generateOpaqueToken(32)
  const tokenHash = hashSecretToken(challengeToken, 'ott')
  const expiresAt = new Date(Date.now() + WEBAUTHN_CHALLENGE_TTL_MS).toISOString()

  await payload.create({
    collection: 'one-time-tokens',
    overrideAccess: true,
    data: {
      user: authed.userId,
      type: 'WEBAUTHN_CHALLENGE',
      tokenHash,
      expiresAt,
      attempts: 0,
      metadata: { challenge: options.challenge },
    },
  })

  return { options, challengeToken }
}

/**
 * Verifies a WebAuthn registration response against a single-use challenge,
 * expected origin, RP ID, and required user verification.
 * Accepts an optional verifier override in unit tests to mock authenticator attestation.
 */
export async function verifyPasskeyRegistration(
  actor: Actor,
  rawInput: unknown,
  verifier: typeof verifyRegistrationResponse = verifyRegistrationResponse,
): Promise<WebAuthnCredentialDto> {
  const authed = assertAuthenticated(actor)
  const input = webauthnRegisterVerifySchema.parse(rawInput)

  const payload = await getPayloadClient()
  const tokenHash = hashSecretToken(input.challengeToken, 'ott')
  const nowIso = new Date().toISOString()

  const found = await payload.find({
    collection: 'one-time-tokens',
    where: {
      and: [
        { user: { equals: authed.userId } },
        { type: { equals: 'WEBAUTHN_CHALLENGE' } },
        { tokenHash: { equals: tokenHash } },
        { usedAt: { exists: false } },
      ],
    },
    limit: 1,
    overrideAccess: true,
    showHiddenFields: true,
  })

  const tokenDoc = found.docs[0]
  if (!tokenDoc) {
    throw new ValidationError('Invalid or already used WebAuthn challenge.')
  }

  // Consume challenge immediately so failed attempts cannot replay the same challenge.
  await payload.update({
    collection: 'one-time-tokens',
    id: tokenDoc.id,
    overrideAccess: true,
    data: { usedAt: nowIso },
  })

  if (tokenDoc.expiresAt <= nowIso) {
    throw new ValidationError('WebAuthn challenge expired. Please try registering your passkey again.')
  }

  const metadata =
    typeof tokenDoc.metadata === 'object' && tokenDoc.metadata !== null
      ? (tokenDoc.metadata as { challenge?: string })
      : null
  const expectedChallenge = metadata?.challenge
  if (!expectedChallenge) {
    throw new ValidationError('Invalid WebAuthn challenge metadata.')
  }

  const { rpID, expectedOrigin } = getWebAuthnRpConfig()

  let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>
  try {
    verification = await verifier({
      response: input.response as unknown as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
    })
  } catch {
    throw new ValidationError('Passkey verification failed. Ensure you are on the expected site origin.')
  }

  if (!verification.verified || !verification.registrationInfo) {
    throw new ValidationError('Passkey verification did not succeed.')
  }

  const { credential } = verification.registrationInfo
  const existingCred = await payload.find({
    collection: 'webauthn-credentials',
    where: { credentialId: { equals: credential.id } },
    limit: 1,
    overrideAccess: true,
  })
  if (existingCred.docs.length > 0) {
    throw new ConflictError('This passkey credential is already registered.')
  }

  const created = await payload.create({
    collection: 'webauthn-credentials',
    overrideAccess: true,
    data: {
      user: authed.userId,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      transports: credential.transports ?? [],
      deviceLabel: input.deviceLabel,
    },
  })

  return toWebAuthnCredentialDto(created)
}
