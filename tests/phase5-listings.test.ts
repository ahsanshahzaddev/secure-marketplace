import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 5 Dynamic Categories, Product Listings, Ownership Evidence & Revisions', () => {
  let services: typeof import('@/server/services')
  let sampleJpeg: Buffer
  let samplePdf: Buffer

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    return `034${String(runId).slice(-6)}${String(phoneCounter).padStart(2, '0')}`
  }

  let adminActor: Extract<Actor, { kind: 'admin' }>
  let sellerA: { userId: number; actor: Actor }
  let sellerB: { userId: number; actor: Actor }
  let unverifiedUser: { userId: number; actor: Actor }
  let activeCategoryId: number

  async function createUser(tag: string, verified: boolean) {
    const email = `p5-${tag}-${runId}@example.com`
    const password = 'phase5testpassword123'
    const reg = await services.registerUser(
      {
        fullName: `Phase5 ${tag}`,
        displayName: `P5${tag}`,
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: `10.5.${phoneCounter}.1` },
    )
    const payload = await services.getPayloadClient()
    if (verified) {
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
    }
    const actor = await services.resolveSessionActor(reg.rawToken)
    return { userId: reg.user.id, actor }
  }

  beforeAll(async () => {
    services = await import('@/server/services')
    sampleJpeg = await sharp({
      create: { width: 48, height: 48, channels: 3, background: { r: 15, g: 76, b: 129 } },
    })
      .jpeg()
      .toBuffer()
    samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF')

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

    ;[sellerA, sellerB, unverifiedUser] = await Promise.all([
      createUser('sellerA', true),
      createUser('sellerB', true),
      createUser('unverified', false),
    ])

    const cats = await services.listActiveCategories()
    activeCategoryId = cats[0]!.id
  })

  it('normalizes dynamic categories, handles concurrent duplicates, validates names, and blocks inactive categories', async () => {
    const uniqueSuffix = String(runId).slice(-5)
    const baseName = `Vintage Gear ${uniqueSuffix}`

    // Concurrent creation race on NFKC/case-insensitive duplicates
    const [r1, r2] = await Promise.all([
      services.createDynamicCategory(sellerA.actor, { name: `  ${baseName}  ` }),
      services.createDynamicCategory(sellerB.actor, { name: baseName.toLowerCase() }),
    ])
    expect(r1.category.id).toBe(r2.category.id)

    const r3 = await services.createDynamicCategory(sellerA.actor, {
      name: baseName.toUpperCase(),
    })
    expect(r3.created).toBe(false)
    expect(r3.category.id).toBe(r1.category.id)

    // Invalid names rejected
    await expect(
      services.createDynamicCategory(sellerA.actor, { name: '<b>HTML</b>' }),
    ).rejects.toThrow()
    await expect(
      services.createDynamicCategory(sellerA.actor, { name: 'Bad\u0007Control' }),
    ).rejects.toThrow()
    await expect(
      services.createDynamicCategory(sellerA.actor, { name: '---' }),
    ).rejects.toThrow()
    await expect(
      services.createDynamicCategory(sellerA.actor, { name: 'A'.repeat(41) }),
    ).rejects.toThrow()

    // Unverified user blocked
    await expect(
      services.createDynamicCategory(unverifiedUser.actor, { name: `NewCat ${uniqueSuffix}` }),
    ).rejects.toThrow(services.ForbiddenError)

    // Inactive category cannot be selected on draft or submit
    const payload = await services.getPayloadClient()
    const inactiveCat = await payload.create({
      collection: 'categories',
      overrideAccess: true,
      data: {
        name: `Inactive ${uniqueSuffix}`,
        normalizedName: `inactive ${uniqueSuffix}`,
        slug: `inactive-${uniqueSuffix}`,
        isActive: false,
      },
    })
    await expect(
      services.createListingDraft(sellerA.actor, {
        title: 'Test Item With Inactive Category',
        categoryId: inactiveCat.id,
      }),
    ).rejects.toThrow(services.ValidationError)
  })

  it('enforces listing state machine, incomplete drafts, ownership evidence rules, and seller/status protections', async () => {
    // Unverified user blocked from listing operations
    await expect(
      services.createListingDraft(unverifiedUser.actor, { title: 'Blocked Draft' }),
    ).rejects.toThrow(services.ForbiddenError)

    // State transition helper matrix checks
    expect(services.resolveListingTransition('DRAFT', 'SUBMIT', 'SELLER')).toBe('PENDING')
    expect(services.resolveListingTransition('PENDING', 'WITHDRAW', 'SELLER')).toBe('DRAFT')
    expect(services.resolveListingTransition('REJECTED', 'EDIT_TO_DRAFT', 'SELLER')).toBe('DRAFT')
    expect(() => services.resolveListingTransition('PENDING', 'APPROVE', 'SELLER')).toThrow(
      services.ConflictError,
    )
    expect(() => services.resolveListingTransition('UNDER_REVIEW', 'APPROVE', 'SELLER')).toThrow(
      services.ForbiddenError,
    )
    expect(() => services.resolveListingTransition('APPROVED', 'WITHDRAW', 'SELLER')).toThrow(
      services.ConflictError,
    )

    // Incomplete draft saves cleanly AND ignores forged seller/status fields
    const draft = await services.createListingDraft(sellerA.actor, {
      title: 'Incomplete Draft Laptop',
      seller: sellerB.userId,
      status: 'APPROVED',
    })
    expect(draft.status).toBe('DRAFT')
    expect(draft.sellerId).toBe(sellerA.userId)
    expect(draft.price).toBeNull()

    const photo = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'laptop.jpg',
      buffer: sampleJpeg,
    })
    const invoicePdf = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'OWNERSHIP_INVOICE',
      filename: 'receipt.pdf',
      buffer: samplePdf,
    })
    const foreignPhoto = await services.uploadPrivateFile(sellerB.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'foreign.jpg',
      buffer: sampleJpeg,
    })

    // Cannot submit with serial number alone (no evidenceFileIds)
    await expect(
      services.submitListingForReview(sellerA.actor, draft.id, {
        title: 'MacBook Pro 14 M3',
        description: 'Great condition laptop with charger and box in Lahore.',
        price: 350000,
        condition: 'LIKE_NEW',
        categoryId: activeCategoryId,
        serialNumber: 'SN-123456789',
        photoIds: [photo.id],
        evidenceFileIds: [],
      }),
    ).rejects.toThrow(/ownership evidence/i)

    // Foreign file rejected
    await expect(
      services.submitListingForReview(sellerA.actor, draft.id, {
        title: 'MacBook Pro 14 M3',
        description: 'Great condition laptop with charger and box in Lahore.',
        price: 350000,
        condition: 'LIKE_NEW',
        categoryId: activeCategoryId,
        photoIds: [foreignPhoto.id],
        evidenceFileIds: [invoicePdf.id],
      }),
    ).rejects.toThrow(services.ForbiddenError)

    // Valid submit -> PENDING
    const submitted = await services.submitListingForReview(sellerA.actor, draft.id, {
      title: 'MacBook Pro 14 M3',
      description: 'Great condition laptop with charger and box in Lahore.',
      price: 350000,
      condition: 'LIKE_NEW',
      categoryId: activeCategoryId,
      serialNumber: 'SN-123456789',
      photoIds: [photo.id],
      evidenceFileIds: [invoicePdf.id],
    })
    expect(submitted.status).toBe('PENDING')
    expect(submitted.submittedAt).not.toBeNull()

    // Photo & evidence on PENDING listing are private to owner/admin (anonymous & sellerB get 404)
    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, photo.id),
    ).rejects.toThrow(services.NotFoundError)
    await expect(
      services.getAuthorizedFileStreamPayload(sellerB.actor, invoicePdf.id),
    ).rejects.toThrow(services.NotFoundError)

    // Withdraw back to DRAFT -> edit -> delete works
    const withdrawn = await services.withdrawListingToDraft(sellerA.actor, draft.id)
    expect(withdrawn.status).toBe('DRAFT')

    await services.deleteSellerListing(sellerA.actor, draft.id)
    await expect(services.getSellerListing(sellerA.actor, draft.id)).rejects.toThrow(
      services.NotFoundError,
    )
  })

  it('handles non-material edits, single open revision, withdraw, reject, atomic applyRevision(), and file privacy', async () => {
    const photoLive = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'live-camera.jpg',
      buffer: sampleJpeg,
    })
    const evidenceLive = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'OWNERSHIP_PHOTO',
      filename: 'live-note.jpg',
      buffer: sampleJpeg,
    })

    const created = await services.createListingDraft(sellerA.actor, {
      title: 'Sony A7 IV Camera Body',
      description: 'Original approved description with shutter count under 5000.',
      price: 450000,
      condition: 'LIKE_NEW',
      categoryId: activeCategoryId,
      photoIds: [photoLive.id],
      evidenceFileIds: [evidenceLive.id],
    })
    await services.submitListingForReview(sellerA.actor, created.id)

    // Simulate admin approval (Phase 6 UI) so listing is APPROVED
    const payload = await services.getPayloadClient()
    await payload.update({
      collection: 'listings',
      id: created.id,
      overrideAccess: true,
      data: {
        status: 'APPROVED',
        approvedAt: new Date().toISOString(),
      },
    })

    // Approved listing photo is now public; ownership evidence remains private!
    const publicPhotoRead = await services.getAuthorizedFileStreamPayload(
      services.anonymousActor,
      photoLive.id,
    )
    expect(publicPhotoRead.buffer.length).toBeGreaterThan(0)
    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, evidenceLive.id),
    ).rejects.toThrow(services.NotFoundError)
    await expect(
      services.getAuthorizedFileStreamPayload(sellerB.actor, evidenceLive.id),
    ).rejects.toThrow(services.NotFoundError)

    // Non-material update applies immediately without creating revision
    const quickUpdated = await services.updateApprovedListingNonMaterial(sellerA.actor, created.id, {
      price: 440000,
      condition: 'GOOD',
      availability: 'SOLD',
    })
    expect(quickUpdated.price).toBe(440000)
    expect(quickUpdated.condition).toBe('GOOD')
    expect(quickUpdated.availability).toBe('SOLD')
    expect(quickUpdated.activeRevision).toBeNull()

    // Restore listing availability to ACTIVE so promoted revision photos become publicly visible
    await services.updateApprovedListingNonMaterial(sellerA.actor, created.id, {
      availability: 'ACTIVE',
    })

    // Material change creates ONE open PENDING revision; live listing stays unchanged
    const revPhoto = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'rev-camera.jpg',
      buffer: sampleJpeg,
    })

    const withRev1 = await services.upsertListingRevision(sellerA.actor, created.id, {
      title: 'Sony A7 IV Camera Body + Kit Lens',
      description: 'Updated description including 28-70mm lens and extra battery.',
      categoryId: activeCategoryId,
      serialNumber: 'REV-SN-1',
      ownershipNotes: 'Updated ownership note for kit lens.',
      photoIds: [revPhoto.id],
      evidenceFileIds: [evidenceLive.id],
    })
    expect(withRev1.title).toBe('Sony A7 IV Camera Body') // live unchanged!
    expect(withRev1.activeRevision).not.toBeNull()
    const revId = withRev1.activeRevision!.id

    // Revision photo MUST remain private before approval
    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, revPhoto.id),
    ).rejects.toThrow(services.NotFoundError)
    await expect(
      services.getAuthorizedFileStreamPayload(sellerB.actor, revPhoto.id),
    ).rejects.toThrow(services.NotFoundError)

    // Editing open revision reuses the same revision ID (single open revision rule)
    const withRevUpdated = await services.upsertListingRevision(sellerA.actor, created.id, {
      title: 'Sony A7 IV Camera Body + 28-70mm Lens',
      description: 'Updated description including 28-70mm lens and two batteries.',
      categoryId: activeCategoryId,
      serialNumber: 'REV-SN-2',
      ownershipNotes: 'Updated ownership note for kit lens.',
      photoIds: [revPhoto.id],
      evidenceFileIds: [evidenceLive.id],
    })
    expect(withRevUpdated.activeRevision!.id).toBe(revId)

    // Withdraw and confirm live listing untouched
    const afterWithdraw = await services.withdrawListingRevision(sellerA.actor, created.id, revId)
    expect(afterWithdraw.activeRevision).toBeNull()
    expect(afterWithdraw.title).toBe('Sony A7 IV Camera Body')

    // Create a second revision and test rejectRevision() -> live listing untouched
    const revPhoto2 = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'rev2-camera.jpg',
      buffer: sampleJpeg,
    })
    const withRev2 = await services.upsertListingRevision(sellerA.actor, created.id, {
      title: 'Rejected Title Change',
      description: 'This proposed revision will be rejected in testing.',
      categoryId: activeCategoryId,
      photoIds: [revPhoto2.id],
      evidenceFileIds: [evidenceLive.id],
    })
    await services.rejectRevision(adminActor, withRev2.activeRevision!.id, 'Photo blurry')
    const afterReject = await services.getSellerListing(sellerA.actor, created.id)
    expect(afterReject.title).toBe('Sony A7 IV Camera Body')
    expect(afterReject.latestRejectedRevision?.reason).toBe('Photo blurry')

    // Create a third revision and test atomic applyRevision()
    const revPhoto3 = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'rev3-camera.jpg',
      buffer: sampleJpeg,
    })
    const withRev3 = await services.upsertListingRevision(sellerA.actor, created.id, {
      title: 'Sony A7 IV Full Approved Revision',
      description: 'Approved revision description with updated kit and batteries.',
      categoryId: activeCategoryId,
      serialNumber: 'REV-FINAL-SN',
      ownershipNotes: 'Final revision notes.',
      photoIds: [revPhoto3.id],
      evidenceFileIds: [evidenceLive.id],
    })

    const applied = await services.applyRevision(adminActor, withRev3.activeRevision!.id)
    expect(applied.title).toBe('Sony A7 IV Full Approved Revision')
    expect(applied.activeRevision).toBeNull()
    expect(applied.photos.map((p) => p.id)).toEqual([revPhoto3.id])

    // Promoted revPhoto3 is now public; superseded photoLive is hidden from anonymous/seller
    const newPublicRead = await services.getAuthorizedFileStreamPayload(
      services.anonymousActor,
      revPhoto3.id,
    )
    expect(newPublicRead.buffer.length).toBeGreaterThan(0)
    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, photoLive.id),
    ).rejects.toThrow(services.NotFoundError)
  })
})
