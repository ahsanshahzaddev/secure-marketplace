import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendEmailVerificationSchema,
  resetPasswordSchema,
  verifyEmailTokenSchema,
  verifyPhoneOtpSchema,
} from '@/lib/validation/auth'
import { env } from '../env'
import { emailProvider } from '../providers/email'
import { smsProvider } from '../providers/sms'
import { hashPassword, verifyPassword } from '../security/argon2'
import { defaultRateLimitStore } from '../security/rate-limit'
import { generateOpaqueToken, generateSixDigitOtp, hashSecretToken } from '../security/tokens'
import { assertAuthenticated, type Actor } from './actor'
import { getPostLoginRedirect } from './auth-context'
import { toUserSelfDto, type UserSelfDto } from './dto'
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  RateLimitError,
  ValidationError,
} from './errors'
import { getPayloadClient } from './payload-client'
import {
  createSession,
  revokeAllUserSessions,
  revokeSessionByToken,
  type SessionMeta,
} from './session'

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours
const PHONE_OTP_TTL_MS = 10 * 60 * 1000 // 10 minutes
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000 // 30 minutes
const PHONE_OTP_MAX_ATTEMPTS = 5

// Dummy Argon2id PHC string used to keep timing consistent when login email is missing.
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

async function enforceRateLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const result = await defaultRateLimitStore.consume(key, { limit, windowMs })
  if (!result.allowed) {
    throw new RateLimitError(result.retryAfterSeconds)
  }
}

async function issueEmailVerificationToken(userId: number, email: string): Promise<void> {
  const payload = await getPayloadClient()
  const rawToken = generateOpaqueToken(32)
  const tokenHash = hashSecretToken(rawToken, 'ott')
  const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString()

  await payload.create({
    collection: 'one-time-tokens',
    overrideAccess: true,
    data: {
      user: userId,
      type: 'EMAIL_VERIFY',
      tokenHash,
      expiresAt,
      attempts: 0,
    },
  })

  const verifyUrl = `${env.APP_URL}/auth/verify-email?token=${encodeURIComponent(rawToken)}`
  await emailProvider.send({
    to: email,
    subject: 'Verify your SecureMarket email address',
    text: `Welcome to SecureMarket. Verify your email by opening this link within 24 hours:\n${verifyUrl}`,
  })
}

export async function registerUser(
  rawInput: unknown,
  meta: SessionMeta = {},
): Promise<{
  user: UserSelfDto
  rawToken: string
  expiresAt: Date
  redirectTo: string
}> {
  const input = registerSchema.parse(rawInput)
  await enforceRateLimit(`register:ip:${meta.ip ?? 'unknown'}`, 10, 15 * 60 * 1000)

  const payload = await getPayloadClient()

  const existingEmail = await payload.find({
    collection: 'users',
    where: { email: { equals: input.email } },
    limit: 1,
    overrideAccess: true,
  })
  if (existingEmail.docs.length > 0) {
    throw new ConflictError('An account with this email address already exists.')
  }

  const existingPhone = await payload.find({
    collection: 'users',
    where: { phone: { equals: input.phone } },
    limit: 1,
    overrideAccess: true,
  })
  if (existingPhone.docs.length > 0) {
    throw new ConflictError('An account with this phone number already exists.')
  }

  const passwordHash = await hashPassword(input.password)

  // Always force USER role and PENDING status; never accept role/status from registration input.
  const created = await payload.create({
    collection: 'users',
    overrideAccess: true,
    data: {
      fullName: input.fullName,
      displayName: input.displayName,
      email: input.email,
      phone: input.phone,
      passwordHash,
      role: 'USER',
      accountStatus: 'PENDING',
      failedLoginCount: 0,
    },
  })

  await issueEmailVerificationToken(created.id, created.email)

  const session = await createSession(created.id, meta)
  const userDto = toUserSelfDto(created)

  return {
    user: userDto,
    rawToken: session.rawToken,
    expiresAt: session.expiresAt,
    redirectTo: '/auth/verify-email',
  }
}

export async function loginUser(
  rawInput: unknown,
  meta: SessionMeta = {},
): Promise<{
  user: UserSelfDto
  rawToken: string
  expiresAt: Date
  redirectTo: string
}> {
  const input = loginSchema.parse(rawInput)
  await enforceRateLimit(`login:${meta.ip ?? 'unknown'}:${input.email}`, 10, 15 * 60 * 1000)

  const payload = await getPayloadClient()
  const found = await payload.find({
    collection: 'users',
    where: { email: { equals: input.email } },
    limit: 1,
    overrideAccess: true,
    showHiddenFields: true,
  })

  const user = found.docs[0]
  if (!user) {
    await verifyPassword(DUMMY_ARGON2_HASH, input.password)
    throw new AuthError('Invalid email or password.')
  }

  const valid = await verifyPassword(user.passwordHash, input.password)
  if (!valid) {
    throw new AuthError('Invalid email or password.')
  }

  if (user.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended.')
  }

  const session = await createSession(user.id, meta)
  const userDto = toUserSelfDto(user)

  return {
    user: userDto,
    rawToken: session.rawToken,
    expiresAt: session.expiresAt,
    redirectTo: getPostLoginRedirect({
      role: userDto.role,
      accountStatus: userDto.accountStatus,
      emailVerified: userDto.emailVerified,
      phoneVerified: userDto.phoneVerified,
    }),
  }
}

export async function logoutUser(
  rawToken: string | null,
  actor: Actor,
  allSessions = false,
): Promise<void> {
  if (allSessions) {
    const authed = assertAuthenticated(actor)
    await revokeAllUserSessions(authed.userId)
    return
  }
  await revokeSessionByToken(rawToken)
}

export async function resendEmailVerification(
  actor: Actor,
  rawInput: unknown = {},
  meta: SessionMeta = {},
): Promise<{ message: string }> {
  const input = resendEmailVerificationSchema.parse(rawInput)
  await enforceRateLimit(`verify-email-resend:${meta.ip ?? 'unknown'}`, 5, 10 * 60 * 1000)

  const payload = await getPayloadClient()

  let targetUserId: number | null = null
  let targetEmail: string | null = null

  if (actor.kind !== 'anonymous') {
    const user = await payload
      .findByID({ collection: 'users', id: actor.userId, overrideAccess: true })
      .catch(() => null)
    if (user && !user.emailVerifiedAt && user.accountStatus !== 'SUSPENDED') {
      targetUserId = user.id
      targetEmail = user.email
    }
  } else if (input.email) {
    const found = await payload.find({
      collection: 'users',
      where: { email: { equals: input.email } },
      limit: 1,
      overrideAccess: true,
    })
    const user = found.docs[0]
    if (user && !user.emailVerifiedAt && user.accountStatus !== 'SUSPENDED') {
      targetUserId = user.id
      targetEmail = user.email
    }
  }

  if (targetUserId && targetEmail) {
    await issueEmailVerificationToken(targetUserId, targetEmail)
  }

  return {
    message:
      'If your account requires email verification, a verification link has been sent to your inbox.',
  }
}

export async function verifyEmailToken(rawInput: unknown): Promise<{ verified: boolean }> {
  const input = verifyEmailTokenSchema.parse(rawInput)
  const payload = await getPayloadClient()
  const tokenHash = hashSecretToken(input.token, 'ott')
  const nowIso = new Date().toISOString()

  const found = await payload.find({
    collection: 'one-time-tokens',
    where: {
      and: [
        { type: { equals: 'EMAIL_VERIFY' } },
        { tokenHash: { equals: tokenHash } },
        { usedAt: { exists: false } },
      ],
    },
    limit: 1,
    overrideAccess: true,
  })

  const tokenDoc = found.docs[0]
  if (!tokenDoc) {
    throw new ValidationError('This verification link is invalid or has already been used.')
  }

  if (tokenDoc.expiresAt <= nowIso) {
    throw new ValidationError('This verification link has expired. Please request a new one.')
  }

  const userId = typeof tokenDoc.user === 'object' ? tokenDoc.user.id : tokenDoc.user
  const user = await payload
    .findByID({ collection: 'users', id: userId, overrideAccess: true })
    .catch(() => null)

  if (!user) {
    throw new ValidationError('Account not found.')
  }
  if (user.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended.')
  }

  await payload.update({
    collection: 'one-time-tokens',
    id: tokenDoc.id,
    overrideAccess: true,
    data: { usedAt: nowIso },
  })

  if (!user.emailVerifiedAt) {
    await payload.update({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
      data: { emailVerifiedAt: nowIso },
    })
  }

  return { verified: true }
}

export async function sendPhoneOtp(actor: Actor): Promise<{ message: string }> {
  const authed = assertAuthenticated(actor)
  await enforceRateLimit(`phone-otp-send:${authed.userId}`, 5, 10 * 60 * 1000)

  const payload = await getPayloadClient()
  const user = await payload.findByID({
    collection: 'users',
    id: authed.userId,
    overrideAccess: true,
  })

  if (user.phoneVerifiedAt) {
    return { message: 'Phone number is already verified.' }
  }

  const nowIso = new Date().toISOString()

  // Invalidate prior unused PHONE_OTP tokens for this user.
  const prior = await payload.find({
    collection: 'one-time-tokens',
    where: {
      and: [
        { user: { equals: user.id } },
        { type: { equals: 'PHONE_OTP' } },
        { usedAt: { exists: false } },
      ],
    },
    limit: 20,
    overrideAccess: true,
  })

  for (const prev of prior.docs) {
    await payload.update({
      collection: 'one-time-tokens',
      id: prev.id,
      overrideAccess: true,
      data: { usedAt: nowIso },
    })
  }

  const otp = generateSixDigitOtp()
  const tokenHash = hashSecretToken(otp, 'ott')
  const expiresAt = new Date(Date.now() + PHONE_OTP_TTL_MS).toISOString()

  await payload.create({
    collection: 'one-time-tokens',
    overrideAccess: true,
    data: {
      user: user.id,
      type: 'PHONE_OTP',
      tokenHash,
      expiresAt,
      attempts: 0,
    },
  })

  await smsProvider.send({
    to: user.phone,
    body: `Your SecureMarket verification code is ${otp}. Expires in 10 minutes. [Simulated SMS]`,
  })

  return { message: 'A 6-digit verification code has been generated (simulated SMS).' }
}

export async function verifyPhoneOtp(actor: Actor, rawInput: unknown): Promise<{ verified: boolean }> {
  const authed = assertAuthenticated(actor)
  const input = verifyPhoneOtpSchema.parse(rawInput)
  await enforceRateLimit(`phone-otp-verify:${authed.userId}`, 15, 10 * 60 * 1000)

  const payload = await getPayloadClient()
  const nowIso = new Date().toISOString()

  const found = await payload.find({
    collection: 'one-time-tokens',
    where: {
      and: [
        { user: { equals: authed.userId } },
        { type: { equals: 'PHONE_OTP' } },
        { usedAt: { exists: false } },
      ],
    },
    sort: '-createdAt',
    limit: 1,
    overrideAccess: true,
    showHiddenFields: true,
  })

  const tokenDoc = found.docs[0]
  if (!tokenDoc) {
    throw new ValidationError('No active verification code found. Please request a new code.')
  }

  if (tokenDoc.expiresAt <= nowIso) {
    throw new ValidationError('Verification code has expired. Please request a new code.')
  }

  if (tokenDoc.attempts >= PHONE_OTP_MAX_ATTEMPTS) {
    throw new ValidationError('Maximum verification attempts exceeded. Please request a new code.')
  }

  const expectedHash = hashSecretToken(input.otp, 'ott')
  if (tokenDoc.tokenHash !== expectedHash) {
    const nextAttempts = tokenDoc.attempts + 1
    await payload.update({
      collection: 'one-time-tokens',
      id: tokenDoc.id,
      overrideAccess: true,
      data: {
        attempts: nextAttempts,
        ...(nextAttempts >= PHONE_OTP_MAX_ATTEMPTS ? { usedAt: nowIso } : {}),
      },
    })
    const remaining = Math.max(0, PHONE_OTP_MAX_ATTEMPTS - nextAttempts)
    throw new ValidationError(
      remaining > 0
        ? `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
        : 'Maximum verification attempts exceeded. Please request a new code.',
    )
  }

  await payload.update({
    collection: 'one-time-tokens',
    id: tokenDoc.id,
    overrideAccess: true,
    data: { usedAt: nowIso },
  })

  await payload.update({
    collection: 'users',
    id: authed.userId,
    overrideAccess: true,
    data: { phoneVerifiedAt: nowIso },
  })

  return { verified: true }
}

export async function requestPasswordReset(
  rawInput: unknown,
  meta: SessionMeta = {},
): Promise<{ message: string }> {
  const input = forgotPasswordSchema.parse(rawInput)
  await enforceRateLimit(`forgot-password:${meta.ip ?? 'unknown'}`, 5, 15 * 60 * 1000)

  const payload = await getPayloadClient()
  const found = await payload.find({
    collection: 'users',
    where: { email: { equals: input.email } },
    limit: 1,
    overrideAccess: true,
    showHiddenFields: true,
  })

  const user = found.docs[0]
  if (user && user.accountStatus !== 'SUSPENDED') {
    const rawToken = generateOpaqueToken(32)
    const tokenHash = hashSecretToken(rawToken, 'ott')
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString()

    await payload.create({
      collection: 'one-time-tokens',
      overrideAccess: true,
      data: {
        user: user.id,
        type: 'PASSWORD_RESET',
        tokenHash,
        expiresAt,
        attempts: 0,
      },
    })

    const resetUrl = `${env.APP_URL}/auth/reset-password?token=${encodeURIComponent(rawToken)}`
    await emailProvider.send({
      to: user.email,
      subject: 'Reset your SecureMarket password',
      text: `You requested a password reset. Open this link within 30 minutes:\n${resetUrl}`,
    })
  }

  // Always return the same generic message regardless of whether the email exists.
  return {
    message:
      'If an account with that email exists, a password reset link has been sent.',
  }
}

export async function resetPassword(rawInput: unknown): Promise<{ reset: boolean }> {
  const input = resetPasswordSchema.parse(rawInput)
  const payload = await getPayloadClient()
  const tokenHash = hashSecretToken(input.token, 'ott')
  const nowIso = new Date().toISOString()

  const found = await payload.find({
    collection: 'one-time-tokens',
    where: {
      and: [
        { type: { equals: 'PASSWORD_RESET' } },
        { tokenHash: { equals: tokenHash } },
        { usedAt: { exists: false } },
      ],
    },
    limit: 1,
    overrideAccess: true,
  })

  const tokenDoc = found.docs[0]
  if (!tokenDoc) {
    throw new ValidationError('This password reset link is invalid or has already been used.')
  }

  if (tokenDoc.expiresAt <= nowIso) {
    throw new ValidationError('This password reset link has expired. Please request a new one.')
  }

  const userId = typeof tokenDoc.user === 'object' ? tokenDoc.user.id : tokenDoc.user
  const user = await payload
    .findByID({ collection: 'users', id: userId, overrideAccess: true })
    .catch(() => null)

  if (!user) {
    throw new ValidationError('Account not found.')
  }
  if (user.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended.')
  }

  const passwordHash = await hashPassword(input.password)

  await payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    data: { passwordHash },
  })

  await payload.update({
    collection: 'one-time-tokens',
    id: tokenDoc.id,
    overrideAccess: true,
    data: { usedAt: nowIso },
  })

  // Security rule: revoke all active sessions on password reset.
  await revokeAllUserSessions(user.id)

  return { reset: true }
}
