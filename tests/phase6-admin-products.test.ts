import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 6 Admin Product Review, Moderation, Visibility & Category Management', () => {
  let services: typeof import('@/server/services')
  let emailModule: typeof import('@/server/providers/email')
  let sampleJpeg: Buffer
  let samplePdf: Buffer

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    return `035${String(runId).slice(-6)}${String(phoneCounter).padStart(2, '0')}`
  }

  let adminActor: Extract<Actor, { kind: 'admin' }>
  let sellerOne: { userId: number; actor: Actor; email: string }
  let sellerTwo: { userId: number; actor: Actor; email: string }
  let activeCategoryId: number

  async function createVerifiedUser(tag: string) {
    const email = `p6-${tag}-${runId}@example.com`
    const password = 'phase6testpassword123'
    const reg = await services.registerUser(
      {
        fullName: `Phase6 ${tag}`,
        displayName: `P6${tag}`,
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: `10.6.${phoneCounter}.1` },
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
    return { userId: reg.user.id, actor, email: reg.user.email }
  }

  async function createSubmittedListing(params: {
    actor: Actor
    title: string
    price: number
    categoryId: number
    tag: string
  }) {
    const photo = await services.uploadPrivateFile(params.actor, {
      kind: 'LISTING_PHOTO',
      buffer: sampleJpeg,
      filename: `${params.tag}-photo.jpg`,
    })
    const invoice = await services.uploadPrivateFile(params.actor, {
      kind: 'OWNERSHIP_INVOICE',
      buffer: samplePdf,
      filename: `${params.tag}-invoice.pdf`,
    })

    const listing = await services.createListingDraft(params.actor, {
      title: params.title,
      description: `Complete verified listing description for ${params.title} with full specs.`,
      price: params.price,
      condition: 'LIKE_NEW',
      categoryId: params.categoryId,
      serialNumber: `SN-${params.tag.toUpperCase()}-100`,
      ownershipNotes: 'Original local purchase receipt attached for verification.',
      photoIds: [photo.id],
      evidenceFileIds: [invoice.id],
    })

    const submitted = await services.submitListingForReview(params.actor, listing.id)
    return { listing: submitted, photoId: photo.id, invoiceId: invoice.id }
  }

  beforeAll(async () => {
    services = await import('@/server/services')
    emailModule = await import('@/server/providers/email')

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

    ;[sellerOne, sellerTwo] = await Promise.all([
      createVerifiedUser('sellerOne'),
      createVerifiedUser('sellerTwo'),
    ])

    const catRes = await services.createDynamicCategory(sellerOne.actor, {
      name: `Phase6 Audio ${String(runId).slice(-5)}`,
    })
    activeCategoryId = catRes.category.id
  })

  it('blocks anonymous and non-admin users from all Phase 6 admin product & category operations', async () => {
    await expect(services.listAdminProductReviewQueue(services.anonymousActor)).rejects.toThrow()
    await expect(services.listAdminProductReviewQueue(sellerOne.actor)).rejects.toThrow()
    await expect(services.listAdminProducts(sellerOne.actor)).rejects.toThrow()
    await expect(services.listAdminCategories(sellerOne.actor)).rejects.toThrow()
    await expect(
      services.updateAdminCategory(sellerOne.actor, activeCategoryId, { isActive: false }),
    ).rejects.toThrow()
    await expect(services.deleteAdminCategory(sellerOne.actor, activeCategoryId)).rejects.toThrow()
    await expect(services.getAdminDashboardStats(sellerOne.actor)).rejects.toThrow()
    await expect(
      services.removeListingByAdmin(sellerOne.actor, 1, { reason: 'Attempted unauthorized remove' }),
    ).rejects.toThrow()
    await expect(services.restoreListingByAdmin(sellerOne.actor, 1)).rejects.toThrow()
  })

  it('handles full new-listing review transitions, stale-state checks, info requests, rejection, approval & stats', async () => {
    const { listing, photoId, invoiceId } = await createSubmittedListing({
        actor: sellerOne.actor,
        title: `<script>alert("xss")</script> Studio DAC ${runId}`,
        price: 85000,
        categoryId: activeCategoryId,
        tag: `dac-${runId}`,
      })

      // Before approval, public cannot read photo or see listing
      await expect(services.getAuthorizedFileStreamPayload(services.anonymousActor, photoId)).rejects.toThrow()
      const prePublic = await services.listPublicApprovedListingDocs({ categoryId: activeCategoryId })
      expect(prePublic.some((l) => l.id === listing.id)).toBe(false)

      // Review queue includes PENDING listing
      const queuePending = await services.listAdminProductReviewQueue(adminActor, {
        type: 'NEW_LISTING',
        status: 'PENDING',
        search: String(runId),
      })
      expect(queuePending.items.some((item) => item.kind === 'NEW_LISTING' && item.id === listing.id)).toBe(
        true,
      )

      // Cannot approve directly from PENDING without START_REVIEW
      await expect(
        services.reviewListingSubmission(adminActor, listing.id, { action: 'APPROVE' }),
      ).rejects.toThrow()

      // Start review moves to UNDER_REVIEW; stale expectedStatus rejects
      const started = await services.reviewListingSubmission(adminActor, listing.id, {
        action: 'START_REVIEW',
        expectedStatus: 'PENDING',
      })
      expect(started.status).toBe('UNDER_REVIEW')
      expect(started.title).toContain('<script>alert("xss")</script>')

      await expect(
        services.reviewListingSubmission(adminActor, listing.id, {
          action: 'START_REVIEW',
          expectedStatus: 'PENDING',
        }),
      ).rejects.toThrow()

      // Request more info returns listing to DRAFT with message
      const infoReq = await services.reviewListingSubmission(adminActor, listing.id, {
        action: 'REQUEST_MORE_INFO',
        expectedStatus: 'UNDER_REVIEW',
        message: 'Please confirm cable accessories included.',
      })
      expect(infoReq.status).toBe('DRAFT')
      expect(infoReq.infoRequestMessage).toContain('cable accessories')

      // Seller resubmits -> Reject -> Seller edits to draft -> Resubmit -> Approve
      await services.submitListingForReview(sellerOne.actor, listing.id)
      await services.reviewListingSubmission(adminActor, listing.id, {
        action: 'START_REVIEW',
        expectedStatus: 'PENDING',
      })
      await expect(
        services.reviewListingSubmission(adminActor, listing.id, {
          action: 'REJECT',
          reason: 'no',
        }),
      ).rejects.toThrow()

      const rejected = await services.reviewListingSubmission(adminActor, listing.id, {
        action: 'REJECT',
        expectedStatus: 'UNDER_REVIEW',
        reason: 'Serial number sticker appears blurry, please update.',
      })
      expect(rejected.status).toBe('REJECTED')
      expect(rejected.rejectionReason).toContain('blurry')

      await services.updateListingDraft(sellerOne.actor, listing.id, {
        title: rejected.title,
        description: rejected.description,
        price: rejected.price,
        condition: rejected.condition,
        categoryId: activeCategoryId,
        serialNumber: 'SN-DAC-CLEAN-100',
        ownershipNotes: rejected.ownershipNotes ?? 'Updated clear photo and serial receipt.',
        photoIds: [photoId],
        evidenceFileIds: [invoiceId],
      })
      await services.submitListingForReview(sellerOne.actor, listing.id)
      await services.reviewListingSubmission(adminActor, listing.id, {
        action: 'START_REVIEW',
        expectedStatus: 'PENDING',
      })
      const approved = await services.reviewListingSubmission(adminActor, listing.id, {
        action: 'APPROVE',
        expectedStatus: 'UNDER_REVIEW',
      })
      expect(approved.status).toBe('APPROVED')
      expect(approved.approvedAt).toBeTruthy()
      expect(approved.decisions.map((d) => d.decision)).toContain('APPROVED')

      // Approved listing photo becomes anonymously readable, while private ownership evidence remains private
      const publicPhoto = await services.getAuthorizedFileStreamPayload(services.anonymousActor, photoId)
      expect(publicPhoto.mimeType).toBe('image/jpeg')

      await expect(services.getAuthorizedFileStreamPayload(services.anonymousActor, invoiceId)).rejects.toThrow()
      await expect(services.getAuthorizedFileStreamPayload(sellerTwo.actor, invoiceId)).rejects.toThrow()
      const adminInvoice = await services.getAuthorizedFileStreamPayload(adminActor, invoiceId)
      expect(adminInvoice.mimeType).toBe('application/pdf')

    // Admin stats reflect live counts & outbox emails recorded
    const stats = await services.getAdminDashboardStats(adminActor)
    expect(stats.totalListings).toBeGreaterThanOrEqual(1)
    expect(stats.approvedListings).toBeGreaterThanOrEqual(1)
    expect(stats.totalPendingApprovals).toBe(stats.pendingNewListings + stats.pendingRevisions)
    const outboxEmails = emailModule.emailProvider.listOutbox()
    expect(
      outboxEmails.some((e) => e.to === sellerOne.email && e.subject.includes('approved')),
    ).toBe(true)
    expect(
      outboxEmails.some((e) => e.to === sellerOne.email && e.subject.includes('rejected')),
    ).toBe(true)
  })

  it('handles revision review workflow (queue, info request, reject, and atomic approve)', async () => {
    const base = await createSubmittedListing({
      actor: sellerTwo.actor,
      title: `Phase6 Camera Body ${runId}`,
      price: 140000,
      categoryId: activeCategoryId,
      tag: `cam-${runId}`,
    })
    await services.reviewListingSubmission(adminActor, base.listing.id, { action: 'START_REVIEW' })
    await services.reviewListingSubmission(adminActor, base.listing.id, { action: 'APPROVE' })

    const newPhoto = await services.uploadPrivateFile(sellerTwo.actor, {
      kind: 'LISTING_PHOTO',
      buffer: sampleJpeg,
      filename: 'rev-photo.jpg',
    })

    const withRev1 = await services.upsertListingRevision(sellerTwo.actor, base.listing.id, {
      title: `Phase6 Camera Body Mark II ${runId}`,
      description: 'Updated description mentioning low shutter count and extra battery.',
      categoryId: activeCategoryId,
      serialNumber: 'CAM-REV-2',
      ownershipNotes: 'Original receipt plus extra battery box invoice included.',
      photoIds: [newPhoto.id],
      evidenceFileIds: [base.invoiceId],
    })
    const rev1Id = withRev1.activeRevision!.id

    // Staged revision photo stays private until approved
    await expect(services.getAuthorizedFileStreamPayload(services.anonymousActor, newPhoto.id)).rejects.toThrow()

    // Combined review queue lists revision clearly distinguished from new listings
    const queueRevs = await services.listAdminProductReviewQueue(adminActor, {
      type: 'REVISION',
      status: 'PENDING',
      search: 'Mark II',
    })
    expect(queueRevs.items.some((i) => i.kind === 'REVISION' && i.id === rev1Id)).toBe(true)

    // Side-by-side detail check
    const revDetail = await services.getAdminRevisionReviewDetail(adminActor, rev1Id)
    expect(revDetail.current.title).toContain('Camera Body')
    expect(revDetail.proposed.title).toContain('Mark II')
    expect(revDetail.proposed.photos.map((p) => p.id)).toEqual([newPhoto.id])

    // Start review -> Request more info -> back to PENDING with reason while live stays intact
    await services.reviewListingRevision(adminActor, rev1Id, {
      action: 'START_REVIEW',
      expectedStatus: 'PENDING',
    })
    const infoRev = await services.reviewListingRevision(adminActor, rev1Id, {
      action: 'REQUEST_MORE_INFO',
      expectedStatus: 'UNDER_REVIEW',
      message: 'Confirm exact shutter actuation count.',
    })
    expect(infoRev.status).toBe('PENDING')
    expect(infoRev.reason).toContain('shutter actuation')

    const sellerViewDuringInfo = await services.getSellerListing(sellerTwo.actor, base.listing.id)
    expect(sellerViewDuringInfo.title).toBe(`Phase6 Camera Body ${runId}`)
    expect(sellerViewDuringInfo.activeRevision?.reason).toContain('shutter actuation')

    // Reject revision -> live listing unchanged, newPhoto superseded
    await services.reviewListingRevision(adminActor, rev1Id, {
      action: 'START_REVIEW',
      expectedStatus: 'PENDING',
    })
    const rejectedRev = await services.reviewListingRevision(adminActor, rev1Id, {
      action: 'REJECT',
      expectedStatus: 'UNDER_REVIEW',
      reason: 'Missing shutter proof image in proposed revision.',
    })
    expect(rejectedRev.status).toBe('REJECTED')
    await expect(services.getAuthorizedFileStreamPayload(sellerTwo.actor, newPhoto.id)).rejects.toThrow()

    // New revision -> Start review -> Approve revision atomically
    const approvedPhoto = await services.uploadPrivateFile(sellerTwo.actor, {
      kind: 'LISTING_PHOTO',
      buffer: sampleJpeg,
      filename: 'rev-approved-photo.jpg',
    })
    const withRev2 = await services.upsertListingRevision(sellerTwo.actor, base.listing.id, {
      title: `Phase6 Camera Body Pro ${runId}`,
      description: 'Updated verified listing description with shutter count proof.',
      categoryId: activeCategoryId,
      serialNumber: 'CAM-REV-PRO',
      ownershipNotes: 'Original receipt plus shutter proof uploaded cleanly.',
      photoIds: [approvedPhoto.id],
      evidenceFileIds: [base.invoiceId],
    })
    const rev2Id = withRev2.activeRevision!.id

    await services.reviewListingRevision(adminActor, rev2Id, {
      action: 'START_REVIEW',
      expectedStatus: 'PENDING',
    })
    const approvedRev = await services.reviewListingRevision(adminActor, rev2Id, {
      action: 'APPROVE',
      expectedStatus: 'UNDER_REVIEW',
    })
    expect(approvedRev.status).toBe('APPROVED')

    const afterApply = await services.getAdminProductDetail(adminActor, base.listing.id)
    expect(afterApply.title).toBe(`Phase6 Camera Body Pro ${runId}`)
    expect(afterApply.photos.map((p) => p.id)).toEqual([approvedPhoto.id])

    // Old replaced live photo is superseded (hidden from anon/seller), new promoted photo is public!
    await expect(services.getAuthorizedFileStreamPayload(services.anonymousActor, base.photoId)).rejects.toThrow()
    const newPublicPhoto = await services.getAuthorizedFileStreamPayload(
      services.anonymousActor,
      approvedPhoto.id,
    )
    expect(newPublicPhoto.mimeType).toBe('image/jpeg')
  })

  it('enforces product removal, restoration prerequisites, and seller suspension visibility without bulk listing mutation', async () => {
    const dedicatedCatRes = await services.createDynamicCategory(sellerTwo.actor, {
      name: `Phase6 Suspension Cat ${String(runId).slice(-4)}`,
    })
    const dedicatedCatId = dedicatedCatRes.category.id

    const created = await createSubmittedListing({
      actor: sellerTwo.actor,
      title: `Suspend Visibility Item ${runId}`,
      price: 42000,
      categoryId: dedicatedCatId,
      tag: `susp-${runId}`,
    })
    await services.reviewListingSubmission(adminActor, created.listing.id, { action: 'START_REVIEW' })
    await services.reviewListingSubmission(adminActor, created.listing.id, { action: 'APPROVE' })

    // Visible while seller is VERIFIED
    expect(
      (await services.listPublicApprovedListingDocs({ categoryId: dedicatedCatId })).some(
        (l) => l.id === created.listing.id,
      ),
    ).toBe(true)
    expect(
      (await services.listPublicMarketplaceCategories()).some((c) => c.id === dedicatedCatId),
    ).toBe(true)

    // Suspending seller hides listing, category filter, and public photo immediately WITHOUT mutating listing status
    await services.suspendUser(adminActor, sellerTwo.userId, {
      reason: 'Temporary moderation check for test coverage.',
    })

    const storedAfterSuspend = await services.getAdminProductDetail(adminActor, created.listing.id)
    expect(storedAfterSuspend.status).toBe('APPROVED')

    expect(
      (await services.listPublicApprovedListingDocs({ categoryId: dedicatedCatId })).some(
        (l) => l.id === created.listing.id,
      ),
    ).toBe(false)
    expect(
      (await services.listPublicMarketplaceCategories()).some((c) => c.id === dedicatedCatId),
    ).toBe(false)
    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, created.photoId),
    ).rejects.toThrow()

    // Reactivating seller automatically restores visibility and photo access
    await services.reactivateUser(adminActor, sellerTwo.userId)
    expect(
      (await services.listPublicApprovedListingDocs({ categoryId: dedicatedCatId })).some(
        (l) => l.id === created.listing.id,
      ),
    ).toBe(true)
    expect(
      (await services.listPublicMarketplaceCategories()).some((c) => c.id === dedicatedCatId),
    ).toBe(true)
    const photoAfterReactivate = await services.getAuthorizedFileStreamPayload(
      services.anonymousActor,
      created.photoId,
    )
    expect(photoAfterReactivate.mimeType).toBe('image/jpeg')

    // Admin removes product -> hides immediately + closes any open revision
    const removed = await services.removeListingByAdmin(adminActor, created.listing.id, {
      reason: 'Counterfeit serial tag reported during compliance check.',
    })
    expect(removed.status).toBe('REMOVED')
    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, created.photoId),
    ).rejects.toThrow()

    // Cannot restore when category is inactive or seller is suspended
    await services.updateAdminCategory(adminActor, dedicatedCatId, { isActive: false })
    await expect(services.restoreListingByAdmin(adminActor, created.listing.id)).rejects.toThrow()

    await services.updateAdminCategory(adminActor, dedicatedCatId, { isActive: true })
    await services.suspendUser(adminActor, sellerTwo.userId, {
      reason: 'Suspended to verify restore check.',
    })
    await expect(services.restoreListingByAdmin(adminActor, created.listing.id)).rejects.toThrow()

    await services.reactivateUser(adminActor, sellerTwo.userId)
    const restored = await services.restoreListingByAdmin(adminActor, created.listing.id, {
      note: 'Compliance issue resolved.',
    })
    expect(restored.status).toBe('APPROVED')
    expect(restored.decisions.map((d) => d.decision)).toContain('RESTORED')
    expect(
      (await services.listPublicApprovedListingDocs({ categoryId: dedicatedCatId })).some(
        (l) => l.id === created.listing.id,
      ),
    ).toBe(true)
  })

  it('supports category rename (stable slug), duplicate protection, activation toggle, and delete reference protection', async () => {
    const unusedCat = await services.createDynamicCategory(adminActor, {
      name: `Phase6 Unused ${String(runId).slice(-4)}`,
    })
    const catId = unusedCat.category.id
    const originalSlug = unusedCat.category.slug

    // Rename preserves slug & rejects duplicate name collision
    const renamed = await services.updateAdminCategory(adminActor, catId, {
      name: `Phase6 Renamed ${String(runId).slice(-4)}`,
    })
    expect(renamed.name).toContain('Phase6 Renamed')
    expect(renamed.slug).toBe(originalSlug)

    await expect(
      services.updateAdminCategory(adminActor, catId, {
        name: `Phase6 Audio ${String(runId).slice(-5)}`,
      }),
    ).rejects.toThrow()

    // Delete works on unused category
    await services.deleteAdminCategory(adminActor, catId)

    // Delete fails on category referenced by listings
    await expect(services.deleteAdminCategory(adminActor, activeCategoryId)).rejects.toThrow()

    // Deactivate prevents new selection while existing approved listings retain the category
    const toggleRes = await services.updateAdminCategory(adminActor, activeCategoryId, {
      isActive: false,
    })
    expect(toggleRes.isActive).toBe(false)

    await expect(
      services.createListingDraft(sellerOne.actor, {
        title: 'Blocked Inactive Category Draft',
        categoryId: activeCategoryId,
      }),
    ).rejects.toThrow()

    // Re-activate category cleans up for normal usage
    const reactivatedCat = await services.updateAdminCategory(adminActor, activeCategoryId, {
      isActive: true,
    })
    expect(reactivatedCat.isActive).toBe(true)

    // Admin product management search & sort work cleanly
    const adminList = await services.listAdminProducts(adminActor, {
      categoryId: activeCategoryId,
      sort: 'price_desc',
    })
    expect(adminList.items.length).toBeGreaterThanOrEqual(2)
  })
})
