import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 7 Public Marketplace, Public Profiles & Account Completion', () => {
  let services: typeof import('@/server/services')
  let largeJpeg: Buffer
  let samplePdf: Buffer

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    return `036${String(runId).slice(-6)}${String(phoneCounter).padStart(2, '0')}`
  }

  let adminActor: Extract<Actor, { kind: 'admin' }>
  let sellerAlpha: { userId: number; actor: Actor; rawToken: string; email: string }
  let sellerBeta: { userId: number; actor: Actor; rawToken: string; email: string }
  let unverifiedUser: { userId: number; actor: Actor; rawToken: string; email: string }

  let laptopsCatId: number
  let laptopsCatSlug: string
  let phonesCatId: number
  let phonesCatSlug: string

  let approvedLaptopId: number
  let approvedLaptopPhotoId: number
  let approvedLaptopEvidenceId: number
  let approvedCheapPhoneId: number
  let approvedExpensivePhoneId: number
  let soldListingId: number
  let soldListingPhotoId: number
  let pendingListingId: number

  async function createVerifiedSeller(tag: string, password = 'phase7password123') {
    const email = `p7-${tag}-${runId}@example.com`
    const reg = await services.registerUser(
      {
        fullName: `Phase7 ${tag}`,
        displayName: `Seller ${tag}`,
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: `10.7.${phoneCounter}.1`, userAgent: `TestAgent-${tag}/1.0` },
    )
    const payload = await services.getPayloadClient()
    const nowIso = new Date().toISOString()
    await payload.update({
      collection: 'users',
      id: reg.user.id,
      overrideAccess: true,
      data: {
        accountStatus: 'VERIFIED',
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: nowIso,
        verifiedAt: nowIso,
      },
    })
    const actor = await services.resolveSessionActor(reg.rawToken)
    return { userId: reg.user.id, actor, rawToken: reg.rawToken, email: reg.user.email }
  }

  async function createApprovedListingForTest(params: {
    sellerActor: Actor
    title: string
    description?: string
    price: number
    condition?: 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR' | 'FOR_PARTS'
    categoryId: number
  }) {
    const photo = await services.uploadPrivateFile(params.sellerActor, {
      kind: 'LISTING_PHOTO',
      filename: `${params.title.slice(0, 12)}.jpg`,
      buffer: largeJpeg,
    })
    const evidence = await services.uploadPrivateFile(params.sellerActor, {
      kind: 'OWNERSHIP_INVOICE',
      filename: `invoice-${runId}.pdf`,
      buffer: samplePdf,
    })
    const created = await services.createListingDraft(params.sellerActor, {
      title: params.title,
      description: params.description ?? `Detailed authentic description for ${params.title}`,
      price: params.price,
      condition: params.condition ?? 'GOOD',
      categoryId: params.categoryId,
      photoIds: [photo.id],
      evidenceFileIds: [evidence.id],
      ownershipNotes: 'Secret seller invoice details never shown publicly',
      serialNumber: 'SECRET-SN-999111',
    })
    await services.submitListingForReview(params.sellerActor, created.id)
    await services.reviewListingSubmission(adminActor, created.id, {
      action: 'START_REVIEW',
    })
    await services.reviewListingSubmission(adminActor, created.id, {
      action: 'APPROVE',
      notes: 'Internal moderation note — never public',
    })
    return { listingId: created.id, photoId: photo.id, evidenceId: evidence.id }
  }

  beforeAll(async () => {
    services = await import('@/server/services')

    // Large 1200x900 image so variant resizing can measurably downscale <= 420px / 960px.
    largeJpeg = await sharp({
      create: {
        width: 1200,
        height: 900,
        channels: 3,
        background: { r: 28, g: 92, b: 148 },
      },
    })
      .jpeg({ quality: 80 })
      .toBuffer()

    samplePdf = Buffer.from(
      '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\nxref\n0 3\n0000000000 65535 f \ntrailer << /Root 1 0 R /Size 3 >>\nstartxref\n100\n%%EOF\n',
      'utf8',
    )

    const payload = await services.getPayloadClient()
    const adminPassword = 'admin7testpassword123'
    const adminHash = await (await import('@/server/security/argon2')).hashPassword(adminPassword)
    const nowIso = new Date().toISOString()

    const adminUser = await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        fullName: 'Phase 7 Admin',
        displayName: 'P7Admin',
        email: `p7-admin-${runId}@example.com`,
        phone: nextPhone(),
        passwordHash: adminHash,
        role: 'ADMIN',
        accountStatus: 'VERIFIED',
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: nowIso,
        verifiedAt: nowIso,
        failedLoginCount: 0,
      },
    })
    adminActor = {
      kind: 'admin',
      userId: adminUser.id,
      role: 'ADMIN',
      accountStatus: 'VERIFIED',
      email: adminUser.email,
      displayName: adminUser.displayName,
    }

    sellerAlpha = await createVerifiedSeller('alpha')
    sellerBeta = await createVerifiedSeller('beta')

    const regUnverified = await services.registerUser(
      {
        fullName: 'Unverified Member',
        displayName: 'UnverifiedUser',
        email: `p7-unverified-${runId}@example.com`,
        phone: nextPhone(),
        password: 'unverifiedpassword123',
        confirmPassword: 'unverifiedpassword123',
        acceptTerms: true,
      },
      { ip: '10.7.99.1' },
    )
    unverifiedUser = {
      userId: regUnverified.user.id,
      actor: await services.resolveSessionActor(regUnverified.rawToken),
      rawToken: regUnverified.rawToken,
      email: regUnverified.user.email,
    }

    const cat1 = await services.createDynamicCategory(sellerAlpha.actor, {
      name: `Laptops-${runId}`,
    })
    laptopsCatId = cat1.category.id
    laptopsCatSlug = cat1.category.slug

    const cat2 = await services.createDynamicCategory(sellerAlpha.actor, {
      name: `Smartphones-${runId}`,
    })
    phonesCatId = cat2.category.id
    phonesCatSlug = cat2.category.slug

    const laptop1 = await createApprovedListingForTest({
      sellerActor: sellerAlpha.actor,
      title: `ThinkPad X1 Carbon P7 ${runId}`,
      price: 185000,
      condition: 'LIKE_NEW',
      categoryId: laptopsCatId,
    })
    approvedLaptopId = laptop1.listingId
    approvedLaptopPhotoId = laptop1.photoId
    approvedLaptopEvidenceId = laptop1.evidenceId

    // Second laptop for related-products check
    await createApprovedListingForTest({
      sellerActor: sellerBeta.actor,
      title: `MacBook Pro M2 P7 ${runId}`,
      price: 310000,
      condition: 'NEW',
      categoryId: laptopsCatId,
    })

    const phone1 = await createApprovedListingForTest({
      sellerActor: sellerAlpha.actor,
      title: `iPhone 13 Mini P7 ${runId}`,
      price: 110000,
      condition: 'FAIR',
      categoryId: phonesCatId,
    })
    approvedCheapPhoneId = phone1.listingId

    const phone2 = await createApprovedListingForTest({
      sellerActor: sellerBeta.actor,
      title: `iPhone 15 Pro P7 ${runId}`,
      price: 340000,
      condition: 'NEW',
      categoryId: phonesCatId,
    })
    approvedExpensivePhoneId = phone2.listingId

    const soldOne = await createApprovedListingForTest({
      sellerActor: sellerAlpha.actor,
      title: `Sold Watch P7 ${runId}`,
      price: 25000,
      condition: 'GOOD',
      categoryId: phonesCatId,
    })
    soldListingId = soldOne.listingId
    soldListingPhotoId = soldOne.photoId
    await services.updateApprovedListingNonMaterial(sellerAlpha.actor, soldListingId, {
      availability: 'SOLD',
    })

    const pendingPhoto = await services.uploadPrivateFile(sellerAlpha.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'pending.jpg',
      buffer: largeJpeg,
    })
    const pendingEvidence = await services.uploadPrivateFile(sellerAlpha.actor, {
      kind: 'OWNERSHIP_INVOICE',
      filename: 'pending.pdf',
      buffer: samplePdf,
    })
    const pendingDraft = await services.createListingDraft(sellerAlpha.actor, {
      title: `Pending Camera P7 ${runId}`,
      description: 'Still waiting admin review',
      price: 75000,
      condition: 'GOOD',
      categoryId: laptopsCatId,
      photoIds: [pendingPhoto.id],
      evidenceFileIds: [pendingEvidence.id],
    })
    await services.submitListingForReview(sellerAlpha.actor, pendingDraft.id)
    pendingListingId = pendingDraft.id
  })

  it('enforces public visibility (APPROVED + ACTIVE + VERIFIED seller) and exact DTO keys', async () => {
    const search = await services.listPublicListings({ q: String(runId), limit: 48 })
    const returnedIds = search.items.map((item) => item.id)

    expect(returnedIds).toContain(approvedLaptopId)
    expect(returnedIds).toContain(approvedCheapPhoneId)
    expect(returnedIds).toContain(approvedExpensivePhoneId)
    expect(returnedIds).not.toContain(soldListingId)
    expect(returnedIds).not.toContain(pendingListingId)

    // Exact card DTO allow-list
    const firstCard = search.items.find((i) => i.id === approvedLaptopId)!
    expect(Object.keys(firstCard).sort()).toEqual([
      'category',
      'condition',
      'createdAt',
      'id',
      'pricePkr',
      'sellerDisplayName',
      'sellerIsVerified',
      'slugId',
      'thumbnailFileId',
      'title',
    ])

    // Sold and pending listings return 404 on detail lookup
    await expect(services.getPublicListingDetail(String(soldListingId))).rejects.toThrow(
      services.NotFoundError,
    )
    await expect(services.getPublicListingDetail(String(pendingListingId))).rejects.toThrow(
      services.NotFoundError,
    )

    // Both numeric ID and slug-ID format resolve cleanly; exact detail DTO has zero private fields
    const byId = await services.getPublicListingDetail(String(approvedLaptopId))
    const bySlug = await services.getPublicListingDetail(firstCard.slugId)
    expect(bySlug.listing.id).toBe(byId.listing.id)

    expect(Object.keys(byId.listing).sort()).toEqual([
      'category',
      'condition',
      'createdAt',
      'description',
      'id',
      'photoFileIds',
      'pricePkr',
      'seller',
      'slugId',
      'title',
      'updatedAt',
    ])
    expect(Object.keys(byId.listing.seller).sort()).toEqual([
      'activeListingCount',
      'avatarFileId',
      'displayName',
      'id',
      'isVerified',
      'memberSince',
    ])

    const serialized = JSON.stringify(byId)
    expect(serialized).not.toContain(sellerAlpha.email)
    expect(serialized).not.toContain('SECRET-SN-999111')
    expect(serialized).not.toContain('Secret seller invoice')
    expect(serialized).not.toContain('Internal moderation note')
  })

  it('supports search, filters, sorting, pagination, related products, and strict validation', async () => {
    // Case-insensitive search
    const iphoneRes = await services.listPublicListings({
      q: `iphone`,
      category: phonesCatSlug,
      sort: 'price_desc',
    })
    const iphoneIds = iphoneRes.items.filter((i) => i.title.includes(String(runId))).map((i) => i.id)
    expect(iphoneIds).toEqual([approvedExpensivePhoneId, approvedCheapPhoneId])

    // Active category slug lookup + price range filtering + condition filter
    const activeLaptopCat = await services.getActiveCategoryBySlug(laptopsCatSlug)
    expect(activeLaptopCat?.id).toBe(laptopsCatId)
    const cheapFilter = await services.listPublicListings({
      q: String(runId),
      minPrice: 100000,
      maxPrice: 190000,
      condition: 'LIKE_NEW',
    })
    expect(cheapFilter.items.map((i) => i.id)).toEqual([approvedLaptopId])

    // Ascending price sort
    const ascRes = await services.listPublicListings({
      category: phonesCatSlug,
      sort: 'price_asc',
    })
    expect(ascRes.items[0]?.id).toBe(approvedCheapPhoneId)

    // Pagination slicing
    const pageOne = await services.listPublicListings({ q: String(runId), limit: 2, page: 1 })
    const pageTwo = await services.listPublicListings({ q: String(runId), limit: 2, page: 2 })
    expect(pageOne.items).toHaveLength(2)
    expect(pageTwo.items.length).toBeGreaterThanOrEqual(2)
    expect(pageOne.items.map((i) => i.id)).not.toContain(pageTwo.items[0]?.id)

    // Related products same category, excludes current
    const detail = await services.getPublicListingDetail(String(approvedLaptopId))
    expect(detail.relatedListings.length).toBe(1)
    expect(detail.relatedListings[0]?.id).not.toBe(approvedLaptopId)
    expect(detail.relatedListings[0]?.category?.id).toBe(laptopsCatId)

    // Invalid query parameters fail cleanly with ValidationError
    await expect(
      services.listPublicListings({ minPrice: 50000, maxPrice: 10000 }),
    ).rejects.toThrow(services.ValidationError)
    await expect(services.listPublicListings({ page: 'abc' })).rejects.toThrow(
      services.ValidationError,
    )
    await expect(services.listPublicListings({ limit: 200 })).rejects.toThrow(
      services.ValidationError,
    )
    await expect(services.listPublicListings({ q: 'a'.repeat(200) })).rejects.toThrow(
      services.ValidationError,
    )
  })

  it('enforces image authorization, variant resizing, and sold/evidence privacy rules', async () => {
    const anon: Actor = { kind: 'anonymous' }

    // Public approved+active+verified photo allows anonymous read + thumb resize + public cache
    const thumbFile = await services.getAuthorizedFileStreamPayload(
      anon,
      approvedLaptopPhotoId,
      'thumb',
    )
    expect(thumbFile.isPublicCacheable).toBe(true)
    const meta = await sharp(thumbFile.buffer).metadata()
    expect(meta.width).toBe(420)

    // Sold listing photo is 404 to anonymous visitors and beta user, readable non-public by owner/admin
    await expect(
      services.getAuthorizedFileStreamPayload(anon, soldListingPhotoId, 'thumb'),
    ).rejects.toThrow(services.NotFoundError)
    await expect(
      services.getAuthorizedFileStreamPayload(sellerBeta.actor, soldListingPhotoId),
    ).rejects.toThrow(services.NotFoundError)
    const ownerSoldRead = await services.getAuthorizedFileStreamPayload(
      sellerAlpha.actor,
      soldListingPhotoId,
    )
    expect(ownerSoldRead.isPublicCacheable).toBe(false)

    // Ownership proof stays strictly owner/admin only
    await expect(
      services.getAuthorizedFileStreamPayload(anon, approvedLaptopEvidenceId),
    ).rejects.toThrow(services.NotFoundError)
    await expect(
      services.getAuthorizedFileStreamPayload(sellerBeta.actor, approvedLaptopEvidenceId),
    ).rejects.toThrow(services.NotFoundError)
    const adminEvidenceRead = await services.getAuthorizedFileStreamPayload(
      adminActor,
      approvedLaptopEvidenceId,
    )
    expect(adminEvidenceRead.isPublicCacheable).toBe(false)
  })

  it('enforces public seller profile privacy rules, showCity opt-in, and suspension hiding', async () => {
    // Initially showCity defaults false even after city set to Lahore if showCity=false
    await services.updateOwnProfile(sellerAlpha.actor, {
      displayName: 'Alpha Verified Store',
      city: 'Lahore',
      showCity: false,
      bio: '<script>alert("xss")</script> Trusted laptop reseller',
    })

    const hiddenCityProfile = await services.getPublicSellerProfile(sellerAlpha.userId)
    expect(Object.keys(hiddenCityProfile.profile).sort()).toEqual([
      'avatarFileId',
      'bio',
      'city',
      'displayName',
      'id',
      'isVerified',
      'memberSince',
    ])
    expect(hiddenCityProfile.profile.city).toBeNull()
    expect(hiddenCityProfile.profile.bio).toContain('<script>alert("xss")</script>')
    expect(hiddenCityProfile.listings.map((l) => l.id)).not.toContain(soldListingId)

    // Opt in showCity
    await services.updateOwnProfile(sellerAlpha.actor, { showCity: true })
    const shownCityProfile = await services.getPublicSellerProfile(sellerAlpha.userId)
    expect(shownCityProfile.profile.city).toBe('Lahore')

    // Unverified and nonexistent profiles identically throw NotFoundError
    await expect(services.getPublicSellerProfile(unverifiedUser.userId)).rejects.toThrow(
      services.NotFoundError,
    )
    await expect(services.getPublicSellerProfile(999999999)).rejects.toThrow(
      services.NotFoundError,
    )

    // Suspending sellerBeta immediately hides their listings and profile publicly, then reactivating restores
    await services.suspendUser(adminActor, sellerBeta.userId, { reason: 'Temporary policy review' })
    await expect(services.getPublicSellerProfile(sellerBeta.userId)).rejects.toThrow(
      services.NotFoundError,
    )
    await expect(services.getPublicListingDetail(String(approvedExpensivePhoneId))).rejects.toThrow(
      services.NotFoundError,
    )
    await services.reactivateUser(adminActor, sellerBeta.userId)
    const restored = await services.getPublicListingDetail(String(approvedExpensivePhoneId))
    expect(restored.listing.id).toBe(approvedExpensivePhoneId)

    // Removing a listing hides both the listing detail and its public photos, restoring brings it back
    await services.removeListingByAdmin(adminActor, approvedExpensivePhoneId, {
      reason: 'Moderation check remove',
    })
    await expect(services.getPublicListingDetail(String(approvedExpensivePhoneId))).rejects.toThrow(
      services.NotFoundError,
    )
    await services.restoreListingByAdmin(adminActor, approvedExpensivePhoneId, {
      reason: 'Moderation check restore',
    })
    const afterRestore = await services.getPublicListingDetail(String(approvedExpensivePhoneId))
    expect(afterRestore.listing.id).toBe(approvedExpensivePhoneId)
  })

  it('enforces strict profile editing allow-list and avatar ownership/kind checks', async () => {
    // Rejects protected identity fields via .strict()
    for (const protectedField of [
      { email: 'hacked@example.com' },
      { phone: '+923001112233' },
      { fullName: 'Changed Legal Name' },
      { role: 'ADMIN' },
      { accountStatus: 'SUSPENDED' },
    ]) {
      await expect(
        services.updateOwnProfile(sellerAlpha.actor, protectedField),
      ).rejects.toThrow(services.ValidationError)
    }

    // Cannot attach another user's avatar
    const betaAvatar = await services.uploadPrivateFile(sellerBeta.actor, {
      kind: 'AVATAR',
      filename: 'beta.jpg',
      buffer: largeJpeg,
    })
    await expect(
      services.updateOwnProfile(sellerAlpha.actor, { avatarFileId: betaAvatar.id }),
    ).rejects.toThrow(services.ForbiddenError)

    // Cannot attach an unverified/foreign or non-AVATAR file
    await expect(
      services.updateOwnProfile(sellerAlpha.actor, { avatarFileId: approvedLaptopEvidenceId }),
    ).rejects.toThrow(services.ValidationError)

    // Verified user attaches own AVATAR; public read works; replacing supersedes previous avatar
    const alphaAvatar1 = await services.uploadPrivateFile(sellerAlpha.actor, {
      kind: 'AVATAR',
      filename: 'alpha1.jpg',
      buffer: largeJpeg,
    })
    const updated1 = await services.updateOwnProfile(sellerAlpha.actor, {
      avatarFileId: alphaAvatar1.id,
    })
    expect(updated1.avatarFileId).toBe(alphaAvatar1.id)

    const anonAvatarRead = await services.getAuthorizedFileStreamPayload(
      { kind: 'anonymous' },
      alphaAvatar1.id,
      'thumb',
    )
    expect(anonAvatarRead.isPublicCacheable).toBe(true)

    const alphaAvatar2 = await services.uploadPrivateFile(sellerAlpha.actor, {
      kind: 'AVATAR',
      filename: 'alpha2.jpg',
      buffer: largeJpeg,
    })
    await services.updateOwnProfile(sellerAlpha.actor, { avatarFileId: alphaAvatar2.id })
    await expect(
      services.getAuthorizedFileStreamPayload({ kind: 'anonymous' }, alphaAvatar1.id),
    ).rejects.toThrow(services.NotFoundError)

    // Unverified user cannot update profile
    await expect(
      services.updateOwnProfile(unverifiedUser.actor, { displayName: 'ShouldFail' }),
    ).rejects.toThrow(services.ForbiddenError)
  })

  it('supports password change preserving current session, session revocation, and passkey final-method guard', async () => {
    const initialPassword = 'phase7password123'
    const rotatedPassword = 'newphase7password456'

    // Create two login sessions for sellerBeta
    const login1 = await services.loginUser(
      { email: sellerBeta.email, password: initialPassword },
      { ip: '10.7.50.1', userAgent: 'DeviceOne/1.0' },
    )
    const login2 = await services.loginUser(
      { email: sellerBeta.email, password: initialPassword },
      { ip: '10.7.50.2', userAgent: 'DeviceTwo/2.0' },
    )

    // Wrong current password rejected
    await expect(
      services.changeOwnPassword(sellerBeta.actor, login1.rawToken, {
        currentPassword: 'wrong-password-123',
        newPassword: rotatedPassword,
        confirmPassword: rotatedPassword,
      }),
    ).rejects.toThrow(services.AuthError)

    // Correct current password succeeds, keeps login1 active, revokes other sessions (login2 & initial register)
    const pwRes = await services.changeOwnPassword(sellerBeta.actor, login1.rawToken, {
      currentPassword: initialPassword,
      newPassword: rotatedPassword,
      confirmPassword: rotatedPassword,
    })
    expect(pwRes.changed).toBe(true)
    expect(pwRes.revokedOtherSessions).toBe(1)

    const active1 = await services.resolveSessionActor(login1.rawToken)
    const active2 = await services.resolveSessionActor(login2.rawToken)
    expect(active1.kind).toBe('user')
    expect(active2.kind).toBe('anonymous')

    // Old password rejected on login, new password works
    await expect(
      services.loginUser({ email: sellerBeta.email, password: initialPassword }, { ip: '10.7.50.3' }),
    ).rejects.toThrow(services.AuthError)
    const loginNew = await services.loginUser(
      { email: sellerBeta.email, password: rotatedPassword },
      { ip: '10.7.50.4', userAgent: 'DeviceThree/3.0' },
    )

    // Listing sessions hides tokenHash and marks isCurrent
    const sessions = await services.listOwnSessions(sellerBeta.actor, loginNew.rawToken)
    expect(sessions.length).toBeGreaterThanOrEqual(2)
    expect(JSON.stringify(sessions)).not.toContain('tokenHash')
    const currentSession = sessions.find((s) => s.isCurrent)
    const otherSession = sessions.find((s) => !s.isCurrent)
    expect(currentSession).toBeTruthy()
    expect(otherSession).toBeTruthy()

    // Cannot revoke another user's session
    await expect(
      services.revokeOwnSession(sellerAlpha.actor, currentSession!.id, sellerAlpha.rawToken),
    ).rejects.toThrow(services.NotFoundError)

    // Owner revoking another own session works without logging out current session
    const revOther = await services.revokeOwnSession(
      sellerBeta.actor,
      otherSession!.id,
      loginNew.rawToken,
    )
    expect(revOther.revokedCurrentSession).toBe(false)
    expect((await services.resolveSessionActor(loginNew.rawToken)).kind).toBe('user')

    // Passkey deletion guard: cannot delete last passkey when account has no usable passwordHash
    const payload = await services.getPayloadClient()
    const passkeyOnlyUser = await createVerifiedSeller('pkonly')
    await payload.update({
      collection: 'users',
      id: passkeyOnlyUser.userId,
      overrideAccess: true,
      data: { passwordHash: 'disabled-passwordless-placeholder' },
    })
    const cred1 = await payload.create({
      collection: 'webauthn-credentials',
      overrideAccess: true,
      data: {
        user: passkeyOnlyUser.userId,
        credentialId: `cred1-${runId}`,
        publicKey: 'pk-bytes-1',
        counter: 0,
        deviceLabel: 'Primary Key',
      },
    })
    const cred2 = await payload.create({
      collection: 'webauthn-credentials',
      overrideAccess: true,
      data: {
        user: passkeyOnlyUser.userId,
        credentialId: `cred2-${runId}`,
        publicKey: 'pk-bytes-2',
        counter: 0,
        deviceLabel: 'Backup Key',
      },
    })

    // Cross-user deletion denied
    await expect(
      services.removeOwnPasskey(sellerBeta.actor, cred1.id),
    ).rejects.toThrow(services.NotFoundError)

    // With 2 passkeys and no password, deleting cred2 succeeds, then deleting final cred1 throws ConflictError
    await services.removeOwnPasskey(passkeyOnlyUser.actor, cred2.id)
    await expect(
      services.removeOwnPasskey(passkeyOnlyUser.actor, cred1.id),
    ).rejects.toThrow(services.ConflictError)

    // Meanwhile, a user WITH an Argon2id password can safely remove their last passkey
    const credBeta = await payload.create({
      collection: 'webauthn-credentials',
      overrideAccess: true,
      data: {
        user: sellerBeta.userId,
        credentialId: `cred-beta-${runId}`,
        publicKey: 'pk-beta-bytes',
        counter: 0,
        deviceLabel: 'Beta Key',
      },
    })
    const removedBetaKey = await services.removeOwnPasskey(sellerBeta.actor, credBeta.id)
    expect(removedBetaKey.deletedId).toBe(credBeta.id)
  })
})
