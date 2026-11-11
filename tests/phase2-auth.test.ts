import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 2 Authentication, Sessions, Verification & Access Control', () => {
  let services: typeof import('@/server/services')
  let hashPassword: typeof import('@/server/security/argon2').hashPassword
  let verifyPassword: typeof import('@/server/security/argon2').verifyPassword
  let hashSecretToken: typeof import('@/server/security/tokens').hashSecretToken
  let assertSameOrigin: typeof import('@/server/security/csrf').assertSameOrigin
  let emailProvider: typeof import('@/server/providers/email').emailProvider
  let smsProvider: typeof import('@/server/providers/sms').smsProvider

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    const suffix = `${String(runId).slice(-7)}${String(phoneCounter).padStart(2, '0')}`
    return `03${suffix}`
  }

  beforeAll(async () => {
    services = await import('@/server/services')
    ;({ hashPassword, verifyPassword } = await import('@/server/security/argon2'))
    ;({ hashSecretToken } = await import('@/server/security/tokens'))
    ;({ assertSameOrigin } = await import('@/server/security/csrf'))
    ;({ emailProvider } = await import('@/server/providers/email'))
    ;({ smsProvider } = await import('@/server/providers/sms'))
    emailProvider.clear()
    smsProvider.clear()
  })

  it('hashes and verifies 12+ char passwords using Argon2id without composition rules', async () => {
    const simplePass = 'correcthorsebatterystaple'
    const hashed = await hashPassword(simplePass)
    expect(hashed.startsWith('$argon2id$')).toBe(true)
    expect(await verifyPassword(hashed, simplePass)).toBe(true)
    expect(await verifyPassword(hashed, 'wrongpasswordvalue')).toBe(false)
  })

  it('registers a PENDING USER, ignores forged role/accountStatus, and handles duplicate email', async () => {
    const email = `RegUser.${runId}@Example.COM`
    const phone = nextPhone()

    const reg = await services.registerUser(
      {
        fullName: 'Test Buyer',
        displayName: 'TestBuyer',
        email,
        phone,
        password: 'mysuperlongpassphrase',
        confirmPassword: 'mysuperlongpassphrase',
        acceptTerms: true,
        // Attempted privilege escalation fields must be ignored:
        role: 'ADMIN',
        accountStatus: 'VERIFIED',
      },
      { ip: `10.0.1.${runId % 250}` },
    )

    expect(reg.user.email).toBe(email.toLowerCase())
    expect(reg.user.phone).toMatch(/^\+923\d{9}$/)
    expect(reg.user.role).toBe('USER')
    expect(reg.user.accountStatus).toBe('PENDING')
    expect(reg.redirectTo).toBe('/auth/verify-email')
    expect((reg.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined()

    // Duplicate email rejected with ConflictError
    await expect(
      services.registerUser(
        {
          fullName: 'Dup User',
          displayName: 'DupUser',
          email: email.toLowerCase(),
          phone: nextPhone(),
          password: 'mysuperlongpassphrase',
          confirmPassword: 'mysuperlongpassphrase',
          acceptTerms: true,
        },
        { ip: `10.0.2.${runId % 250}` },
      ),
    ).rejects.toThrow(services.ConflictError)
  })

  it('handles correct and incorrect login and revokes session on logout', async () => {
    const email = `login-${runId}@example.com`
    const password = 'longloginpassphrase1'
    await services.registerUser(
      {
        fullName: 'Login Tester',
        displayName: 'LoginTester',
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: '10.0.3.1' },
    )

    await expect(
      services.loginUser({ email, password: 'wrongpassphrase1' }, { ip: '10.0.3.2' }),
    ).rejects.toThrow(services.AuthError)

    const loginRes = await services.loginUser({ email, password }, { ip: '10.0.3.3' })
    expect(loginRes.rawToken.length).toBeGreaterThanOrEqual(32)

    const actor = await services.resolveSessionActor(loginRes.rawToken)
    expect(actor.kind).toBe('user')
    if (actor.kind !== 'anonymous') {
      expect(actor.email).toBe(email)
    }

    await services.logoutUser(loginRes.rawToken, actor, false)
    const afterLogout = await services.resolveSessionActor(loginRes.rawToken)
    expect(afterLogout.kind).toBe('anonymous')
  })

  it('verifies email once, verifies simulated phone OTP, and rejects expired tokens', async () => {
    emailProvider.clear()
    smsProvider.clear()

    const email = `verify-${runId}@example.com`
    const password = 'verifymyaccountpassword'
    const reg = await services.registerUser(
      {
        fullName: 'Verify User',
        displayName: 'VerifyUser',
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: '10.0.4.1' },
    )

    const sentEmails = emailProvider.listOutbox()
    const verifyEmail = sentEmails.find((e) => e.to === email)
    expect(verifyEmail).toBeDefined()
    const tokenMatch = verifyEmail!.text.match(/token=([^&\s]+)/)
    expect(tokenMatch).not.toBeNull()
    const rawEmailToken = decodeURIComponent(tokenMatch![1]!)

    const verifyRes = await services.verifyEmailToken({ token: rawEmailToken })
    expect(verifyRes.verified).toBe(true)

    // Single-use: second attempt fails
    await expect(services.verifyEmailToken({ token: rawEmailToken })).rejects.toThrow(
      services.ValidationError,
    )

    // Phone OTP flow
    const actor = await services.resolveSessionActor(reg.rawToken)
    await services.sendPhoneOtp(actor)
    const sentSms = smsProvider.listOutbox()
    const otpMsg = sentSms.find((s) => s.to === reg.user.phone)
    expect(otpMsg).toBeDefined()
    const otpMatch = otpMsg!.body.match(/\b(\d{6})\b/)
    expect(otpMatch).not.toBeNull()

    const phoneRes = await services.verifyPhoneOtp(actor, { otp: otpMatch![1]! })
    expect(phoneRes.verified).toBe(true)

    // Expired token rejection check
    const payload = await services.getPayloadClient()
    const expiredRaw = 'expired_token_test_value_123456'
    await payload.create({
      collection: 'one-time-tokens',
      overrideAccess: true,
      data: {
        user: reg.user.id,
        type: 'EMAIL_VERIFY',
        tokenHash: hashSecretToken(expiredRaw, 'ott'),
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
        attempts: 0,
      },
    })
    await expect(services.verifyEmailToken({ token: expiredRaw })).rejects.toThrow(
      /expired/i,
    )
  })

  it('resets password with Argon2id and revokes all existing sessions', async () => {
    emailProvider.clear()
    const email = `reset-${runId}@example.com`
    const oldPass = 'oldpasswordisverysecure'
    const newPass = 'newpasswordisalsosecure'

    await services.registerUser(
      {
        fullName: 'Reset User',
        displayName: 'ResetUser',
        email,
        phone: nextPhone(),
        password: oldPass,
        confirmPassword: oldPass,
        acceptTerms: true,
      },
      { ip: '10.0.5.1' },
    )

    const s1 = await services.loginUser({ email, password: oldPass }, { ip: '10.0.5.2' })
    const s2 = await services.loginUser({ email, password: oldPass }, { ip: '10.0.5.3' })

    const forgotRes = await services.requestPasswordReset({ email }, { ip: '10.0.5.4' })
    const missingForgotRes = await services.requestPasswordReset(
      { email: `nonexistent-${runId}@example.com` },
      { ip: '10.0.5.5' },
    )
    expect(forgotRes.message).toBe(missingForgotRes.message)

    const resetEmail = emailProvider
      .listOutbox()
      .find((e) => e.to === email && e.subject.toLowerCase().includes('reset'))
    expect(resetEmail).toBeDefined()
    const resetToken = decodeURIComponent(resetEmail!.text.match(/token=([^&\s]+)/)![1]!)

    await services.resetPassword({
      token: resetToken,
      password: newPass,
      confirmPassword: newPass,
    })

    // Both old sessions must be revoked
    expect((await services.resolveSessionActor(s1.rawToken)).kind).toBe('anonymous')
    expect((await services.resolveSessionActor(s2.rawToken)).kind).toBe('anonymous')

    // Old password rejected, new password succeeds
    await expect(
      services.loginUser({ email, password: oldPass }, { ip: '10.0.5.6' }),
    ).rejects.toThrow(services.AuthError)
    const afterResetLogin = await services.loginUser({ email, password: newPass }, { ip: '10.0.5.7' })
    expect(afterResetLogin.user.email).toBe(email)
  })

  it('enforces role, verification, suspension, and CSRF guards', async () => {
    const email = `access-${runId}@example.com`
    const password = 'accesscontrolpassword12'
    const reg = await services.registerUser(
      {
        fullName: 'Access User',
        displayName: 'AccessUser',
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: '10.0.6.1' },
    )

    const pendingActor = await services.resolveSessionActor(reg.rawToken)
    // Unverified (PENDING) user cannot access protected marketplace or admin actions
    expect(() => services.assertVerified(pendingActor)).toThrow(services.ForbiddenError)
    expect(() => services.assertAdmin(pendingActor)).toThrow(services.ForbiddenError)

    // Promote to VERIFIED (still USER) -> verified succeeds, admin still forbidden
    const payload = await services.getPayloadClient()
    await payload.update({
      collection: 'users',
      id: reg.user.id,
      overrideAccess: true,
      data: { accountStatus: 'VERIFIED' },
    })
    const verifiedActor = await services.resolveSessionActor(reg.rawToken)
    expect(services.assertVerified(verifiedActor).userId).toBe(reg.user.id)
    expect(() => services.assertAdmin(verifiedActor)).toThrow(services.ForbiddenError)

    // Suspend user -> existing session invalidated immediately and login rejected
    await payload.update({
      collection: 'users',
      id: reg.user.id,
      overrideAccess: true,
      data: { accountStatus: 'SUSPENDED', suspensionReason: 'Policy violation' },
    })
    const suspendedActor = await services.resolveSessionActor(reg.rawToken)
    expect(suspendedActor.kind).toBe('anonymous')
    await expect(
      services.loginUser({ email, password }, { ip: '10.0.6.2' }),
    ).rejects.toThrow(services.ForbiddenError)

    // Cross-origin CSRF check
    const crossOriginReq = new Request('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example.com' },
    })
    expect(() => assertSameOrigin(crossOriginReq)).toThrow(services.ForbiddenError)
  })
})
