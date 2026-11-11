import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 4 Admin Portal, Verification Review & User Management', () => {
  let services: typeof import('@/server/services')
  let emailProvider: typeof import('@/server/providers/email').emailProvider

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    return `032${String(runId).slice(-6)}${String(phoneCounter).padStart(2, '0')}`
  }

  let adminActor: Extract<Actor, { kind: 'admin' }>
  let sampleJpeg: Buffer

  async function createApplicantWithSubmission(tag: string) {
    const email = `p4-${tag}-${runId}@example.com`
    const password = 'phase4applicantpassword12'
    const reg = await services.registerUser(
      {
        fullName: `Phase4 ${tag}`,
        displayName: `P4${tag}`,
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: `10.4.${phoneCounter}.1` },
    )
    const payload = await services.getPayloadClient()
    const nowIso = new Date().toISOString()
    await payload.update({
      collection: 'users',
      id: reg.user.id,
      overrideAccess: true,
      data: {
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: nowIso,
      },
    })
    await payload.create({
      collection: 'webauthn-credentials',
      overrideAccess: true,
      data: {
        user: reg.user.id,
        credentialId: `p4-cred-${tag}-${runId}`,
        publicKey: 'AQID',
        counter: 0,
        deviceLabel: 'Test Device',
      },
    })

    const actor = await services.resolveSessionActor(reg.rawToken)
    const f = await services.uploadPrivateFile(actor, {
      kind: 'CNIC_FRONT',
      filename: 'front.jpg',
      buffer: sampleJpeg,
    })
    const b = await services.uploadPrivateFile(actor, {
      kind: 'CNIC_BACK',
      filename: 'back.jpg',
      buffer: sampleJpeg,
    })
    const s = await services.uploadPrivateFile(actor, {
      kind: 'SELFIE',
      filename: 'selfie.jpg',
      buffer: sampleJpeg,
    })

    const app = await services.submitVerificationApplication(actor, {
      cnicNumber: '12345-1234567-1',
      dateOfBirth: '1998-04-12',
      address: 'House 9, Street 2, Model Town',
      city: 'Lahore',
      cnicFrontFileId: f.id,
      cnicBackFileId: b.id,
      selfieFileId: s.id,
    })

    return { userId: reg.user.id, email, password, rawToken: reg.rawToken, actor, app, payload }
  }

  beforeAll(async () => {
    services = await import('@/server/services')
    ;({ emailProvider } = await import('@/server/providers/email'))
    sampleJpeg = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 20, g: 80, b: 140 } },
    })
      .jpeg()
      .toBuffer()

    const payload = await services.getPayloadClient()
    const admins = await payload.find({
      collection: 'users',
      where: { role: { equals: 'ADMIN' } },
      limit: 1,
      overrideAccess: true,
    })
    const adminDoc = admins.docs[0]!
    adminActor = {
      kind: 'admin',
      userId: adminDoc.id,
      role: 'ADMIN',
      accountStatus: 'VERIFIED',
      email: adminDoc.email,
      displayName: adminDoc.displayName,
    }
  })

  it('rejects anonymous and normal users from admin operations', async () => {
    const normalUser: Actor = {
      kind: 'user',
      userId: 99999,
      role: 'USER',
      accountStatus: 'VERIFIED',
      email: 'normal@example.com',
      displayName: 'Normal',
    }

    await expect(services.getAdminDashboardStats(services.anonymousActor)).rejects.toThrow(
      services.AuthError,
    )
    await expect(services.getAdminDashboardStats(normalUser)).rejects.toThrow(
      services.ForbiddenError,
    )
    await expect(services.listVerificationApplications(normalUser, {})).rejects.toThrow(
      services.ForbiddenError,
    )
    await expect(services.listAdminUsers(normalUser, {})).rejects.toThrow(
      services.ForbiddenError,
    )

    const stats = await services.getAdminDashboardStats(adminActor)
    expect(stats.totalUsers).toBeGreaterThanOrEqual(1)
  })

  it('supports verification review workflow, enforces status rules, and grants verified access on approval', async () => {
    emailProvider.clear()
    const target = await createApplicantWithSubmission('approve')

    // List omits CNIC numbers
    const queue = await services.listVerificationApplications(adminActor, {
      search: target.email,
    })
    expect(queue.items.length).toBe(1)
    expect((queue.items[0] as unknown as Record<string, unknown>).cnicNumber).toBeUndefined()

    // Start review: SUBMITTED -> UNDER_REVIEW
    const started = await services.reviewVerificationApplication(adminActor, target.app.id, {
      action: 'START_REVIEW',
    })
    expect(started.status).toBe('UNDER_REVIEW')
    expect(started.decisions.some((d) => d.decision === 'UNDER_REVIEW')).toBe(true)

    // Cannot start review again once UNDER_REVIEW
    await expect(
      services.reviewVerificationApplication(adminActor, target.app.id, { action: 'START_REVIEW' }),
    ).rejects.toThrow(services.ConflictError)

    // Reject without reason & request more info without message fail validation
    await expect(
      services.reviewVerificationApplication(adminActor, target.app.id, {
        action: 'REJECT',
        reason: 'no',
      }),
    ).rejects.toThrow()
    await expect(
      services.reviewVerificationApplication(adminActor, target.app.id, {
        action: 'REQUEST_MORE_INFO',
        message: '',
      }),
    ).rejects.toThrow()

    // Approve -> APPROVED + user VERIFIED + verifiedAt set
    const approved = await services.reviewVerificationApplication(adminActor, target.app.id, {
      action: 'APPROVE',
    })
    expect(approved.status).toBe('APPROVED')
    expect(approved.applicant.accountStatus).toBe('VERIFIED')

    const freshActor = await services.resolveSessionActor(target.rawToken)
    expect(services.assertVerified(freshActor).userId).toBe(target.userId)

    // Cannot transition again after terminal APPROVED
    await expect(
      services.reviewVerificationApplication(adminActor, target.app.id, {
        action: 'REJECT',
        reason: 'Trying to override terminal status',
      }),
    ).rejects.toThrow(services.ConflictError)

    // Notification recorded in outbox
    const notif = emailProvider.listOutbox().find((e) => e.to === target.email)
    expect(notif).toBeDefined()
  })

  it('allows rejected users to resubmit a new application attempt and supports MORE_INFO_REQUIRED', async () => {
    const target = await createApplicantWithSubmission('reject')

    const rejected = await services.reviewVerificationApplication(adminActor, target.app.id, {
      action: 'REJECT',
      reason: 'CNIC specimen image is cropped on the corner.',
    })
    expect(rejected.status).toBe('REJECTED')
    expect(rejected.applicant.accountStatus).toBe('REJECTED')

    // Re-resolve actor with updated REJECTED status and submit Attempt #2
    const updatedActor = await services.resolveSessionActor(target.rawToken)
    const f2 = await services.uploadPrivateFile(updatedActor, {
      kind: 'CNIC_FRONT',
      filename: 'front2.jpg',
      buffer: sampleJpeg,
    })
    const b2 = await services.uploadPrivateFile(updatedActor, {
      kind: 'CNIC_BACK',
      filename: 'back2.jpg',
      buffer: sampleJpeg,
    })
    const s2 = await services.uploadPrivateFile(updatedActor, {
      kind: 'SELFIE',
      filename: 'selfie2.jpg',
      buffer: sampleJpeg,
    })

    const attempt2 = await services.submitVerificationApplication(updatedActor, {
      cnicNumber: '12345-1234567-1',
      dateOfBirth: '1998-04-12',
      address: 'House 9, Street 2, Model Town',
      city: 'Lahore',
      cnicFrontFileId: f2.id,
      cnicBackFileId: b2.id,
      selfieFileId: s2.id,
    })
    expect(attempt2.attemptNumber).toBe(2)
    expect(attempt2.status).toBe('SUBMITTED')

    // Admin requests more info on Attempt 2
    const moreInfo = await services.reviewVerificationApplication(adminActor, attempt2.id, {
      action: 'REQUEST_MORE_INFO',
      message: 'Please provide a clearer selfie in brighter lighting.',
    })
    expect(moreInfo.status).toBe('MORE_INFO_REQUIRED')
    expect(moreInfo.applicant.accountStatus).toBe('MORE_INFO_REQUIRED')
  })

  it('manages users, enforces self/admin suspension restrictions, revokes sessions, and restores accurate status on reactivation', async () => {
    // 1. Create a second admin to verify admins cannot suspend other admins or themselves
    const payload = await services.getPayloadClient()
    const secondAdminReg = await services.registerUser(
      {
        fullName: 'Second Admin',
        displayName: 'Admin2',
        email: `p4-admin2-${runId}@example.com`,
        phone: nextPhone(),
        password: 'secondadminpassword12',
        confirmPassword: 'secondadminpassword12',
        acceptTerms: true,
      },
      { ip: '10.4.99.1' },
    )
    await payload.update({
      collection: 'users',
      id: secondAdminReg.user.id,
      overrideAccess: true,
      data: { role: 'ADMIN', accountStatus: 'VERIFIED' },
    })

    await expect(
      services.suspendUser(adminActor, adminActor.userId, { reason: 'Self suspend test' }),
    ).rejects.toThrow(services.ForbiddenError)

    await expect(
      services.suspendUser(adminActor, secondAdminReg.user.id, { reason: 'Other admin test' }),
    ).rejects.toThrow(services.ForbiddenError)

    // 2. Suspend a VERIFIED user -> sessions revoked -> reactivation restores VERIFIED
    const verifiedTarget = await createApplicantWithSubmission('suspend-verified')
    await services.reviewVerificationApplication(adminActor, verifiedTarget.app.id, {
      action: 'APPROVE',
    })
    expect((await services.resolveSessionActor(verifiedTarget.rawToken)).kind).toBe('user')

    const suspended = await services.suspendUser(adminActor, verifiedTarget.userId, {
      reason: 'Suspicious duplicate listings',
    })
    expect(suspended.accountStatus).toBe('SUSPENDED')
    expect(suspended.suspensionReason).toBe('Suspicious duplicate listings')
    expect((await services.resolveSessionActor(verifiedTarget.rawToken)).kind).toBe('anonymous')

    const reactivatedVerified = await services.reactivateUser(adminActor, verifiedTarget.userId)
    expect(reactivatedVerified.accountStatus).toBe('VERIFIED')
    expect(reactivatedVerified.suspensionReason).toBeNull()

    // 3. Suspend an unverified PENDING user -> reactivation restores PENDING (never VERIFIED!)
    const pendingReg = await services.registerUser(
      {
        fullName: 'Pending Suspend',
        displayName: 'PendSusp',
        email: `p4-pend-${runId}@example.com`,
        phone: nextPhone(),
        password: 'pendingsuspendpass12',
        confirmPassword: 'pendingsuspendpass12',
        acceptTerms: true,
      },
      { ip: '10.4.99.2' },
    )
    await services.suspendUser(adminActor, pendingReg.user.id, { reason: 'Abuse check' })
    const reactivatedPending = await services.reactivateUser(adminActor, pendingReg.user.id)
    expect(reactivatedPending.accountStatus).toBe('PENDING')

    // 4. Verify listAdminUsers returns real items without passwordHash
    const usersList = await services.listAdminUsers(adminActor, { search: pendingReg.user.email })
    expect(usersList.items.length).toBe(1)
    expect((usersList.items[0] as unknown as Record<string, unknown>).passwordHash).toBeUndefined()
  })

  it('computes dashboard statistics accurately from database counts', async () => {
    const payload = await services.getPayloadClient()
    const [stats, usersTotal, verifiedTotal, submittedTotal] = await Promise.all([
      services.getAdminDashboardStats(adminActor),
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
    ])

    expect(stats.totalUsers).toBe(usersTotal.totalDocs)
    expect(stats.verifiedUsers).toBe(verifiedTotal.totalDocs)
    expect(stats.pendingApplications).toBe(submittedTotal.totalDocs)
  })
})
