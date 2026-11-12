import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { MessageBusEvent } from '@/server/realtime/message-bus'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 8 Buyer-Seller Messaging (SSE) & Reporting System', () => {
  let services: typeof import('@/server/services')
  let messageBusMod: typeof import('@/server/realtime/message-bus')
  let largeJpeg: Buffer
  let samplePdf: Buffer

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    return `038${String(runId).slice(-6)}${String(phoneCounter).padStart(2, '0')}`
  }

  let adminActor: Extract<Actor, { kind: 'admin' }>
  let sellerAlpha: { userId: number; actor: Actor; rawToken: string; email: string }
  let buyerBeta: { userId: number; actor: Actor; rawToken: string; email: string }
  let buyerGamma: { userId: number; actor: Actor; rawToken: string; email: string }
  let floodUser: { userId: number; actor: Actor; rawToken: string; email: string }
  let unverifiedUser: { userId: number; actor: Actor; rawToken: string; email: string }

  let electronicsCatId: number
  let publicListingA: { id: number; slugId: string }
  let publicListingB: { id: number; slugId: string }
  let pendingListingId: number
  let soldListingId: number

  async function createVerifiedUser(tag: string, password = 'phase8password123') {
    const email = `p8-${tag}-${runId}@example.com`
    const reg = await services.registerUser(
      {
        fullName: `Phase8 ${tag}`,
        displayName: `User ${tag}`,
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: `10.8.${phoneCounter}.1`, userAgent: `Phase8Agent-${tag}/1.0` },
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

  async function createListingWithStatus(params: {
    sellerActor: Actor
    title: string
    price: number
    categoryId: number
    approve?: boolean
  }) {
    const photo = await services.uploadPrivateFile(params.sellerActor, {
      kind: 'LISTING_PHOTO',
      filename: `${params.title.slice(0, 10)}.jpg`,
      buffer: largeJpeg,
    })
    const evidence = await services.uploadPrivateFile(params.sellerActor, {
      kind: 'OWNERSHIP_INVOICE',
      filename: `invoice-${runId}.pdf`,
      buffer: samplePdf,
    })
    const draft = await services.createListingDraft(params.sellerActor, {
      title: params.title,
      description: 'Original verified hardware sold with receipt and full accessories.',
      price: params.price,
      condition: 'LIKE_NEW',
      categoryId: params.categoryId,
      photoIds: [photo.id],
      evidenceFileIds: [evidence.id],
      ownershipNotes: 'Store receipt uploaded',
    })
    const submitted = await services.submitListingForReview(params.sellerActor, draft.id)
    if (params.approve === false) {
      return { id: submitted.id, slugId: services.makeListingSlugId(submitted.id, submitted.title) }
    }
    await services.reviewListingSubmission(adminActor, submitted.id, { action: 'START_REVIEW' })
    await services.reviewListingSubmission(adminActor, submitted.id, {
      action: 'APPROVE',
      notes: 'Approved for Phase 8 testing',
    })
    return { id: submitted.id, slugId: services.makeListingSlugId(submitted.id, submitted.title) }
  }

  beforeAll(async () => {
    services = await import('@/server/services')
    messageBusMod = await import('@/server/realtime/message-bus')
    messageBusMod.messageEventBus.resetForTests()

    largeJpeg = await sharp({
      create: {
        width: 900,
        height: 600,
        channels: 3,
        background: { r: 22, g: 76, b: 130 },
      },
    })
      .jpeg({ quality: 82 })
      .toBuffer()

    samplePdf = Buffer.from(
      '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n%%EOF\n',
      'utf8',
    )

    const payload = await services.getPayloadClient()
    const adminRes = await payload.find({
      collection: 'users',
      where: { role: { equals: 'ADMIN' } },
      limit: 1,
      overrideAccess: true,
    })
    if (adminRes.docs.length === 0) {
      throw new Error('Seeded ADMIN account required before running Phase 8 tests.')
    }
    const adminDoc = adminRes.docs[0]!
    if (!adminDoc) {
      throw new Error('Seeded ADMIN account required before running Phase 8 tests.')
    }
    adminActor = {
      kind: 'admin',
      userId: adminDoc.id,
      role: 'ADMIN',
      accountStatus: adminDoc.accountStatus,
      email: adminDoc.email,
      displayName: adminDoc.displayName,
    }

    sellerAlpha = await createVerifiedUser('AlphaSeller')
    buyerBeta = await createVerifiedUser('BetaBuyer')
    buyerGamma = await createVerifiedUser('GammaOutsider')
    floodUser = await createVerifiedUser('FloodTester')

    const unvReg = await services.registerUser(
      {
        fullName: 'Unverified Buyer',
        displayName: 'UnverifiedBuyer',
        email: `p8-unverified-${runId}@example.com`,
        phone: nextPhone(),
        password: 'phase8password123',
        confirmPassword: 'phase8password123',
        acceptTerms: true,
      },
      { ip: '10.8.99.1', userAgent: 'Phase8Agent-Unv/1.0' },
    )
    unverifiedUser = {
      userId: unvReg.user.id,
      actor: await services.resolveSessionActor(unvReg.rawToken),
      rawToken: unvReg.rawToken,
      email: unvReg.user.email,
    }

    const catRes = await services.createDynamicCategory(sellerAlpha.actor, {
      name: `P8 Hardware ${runId}`,
    })
    electronicsCatId = catRes.category.id

    publicListingA = await createListingWithStatus({
      sellerActor: sellerAlpha.actor,
      title: `Workstation GPU RTX 4070 ${runId}`,
      price: 185000,
      categoryId: electronicsCatId,
      approve: true,
    })

    publicListingB = await createListingWithStatus({
      sellerActor: sellerAlpha.actor,
      title: `Mechanical Split Keyboard ${runId}`,
      price: 24000,
      categoryId: electronicsCatId,
      approve: true,
    })

    const pendingRes = await createListingWithStatus({
      sellerActor: sellerAlpha.actor,
      title: `Pending Camera Lens ${runId}`,
      price: 42000,
      categoryId: electronicsCatId,
      approve: false,
    })
    pendingListingId = pendingRes.id

    const soldRes = await createListingWithStatus({
      sellerActor: sellerAlpha.actor,
      title: `Sold Display Panel ${runId}`,
      price: 64000,
      categoryId: electronicsCatId,
      approve: true,
    })
    soldListingId = soldRes.id
    await services.updateApprovedListingNonMaterial(sellerAlpha.actor, soldListingId, {
      availability: 'SOLD',
    })
  }, 60_000)

  it('enforces verification, self-listing exclusion, public visibility, unique thread concurrency & zero PII', async () => {
    const anon: Actor = { kind: 'anonymous' }

    await expect(
      services.startConversation(anon, {
        listingId: publicListingA.id,
        body: 'Hello',
      }),
    ).rejects.toThrow()

    await expect(
      services.startConversation(unverifiedUser.actor, {
        listingId: publicListingA.id,
        body: 'Unverified inquiry',
      }),
    ).rejects.toThrow(/verification/i)

    // Seller cannot message self about own listing
    await expect(
      services.startConversation(sellerAlpha.actor, {
        listingId: publicListingA.id,
        body: 'Buying my own item',
      }),
    ).rejects.toThrow(/own listing/i)

    // Cannot start conversation on pending or sold listings
    await expect(
      services.startConversation(buyerBeta.actor, {
        listingId: pendingListingId,
        body: 'Pending item check',
      }),
    ).rejects.toThrow()

    await expect(
      services.startConversation(buyerBeta.actor, {
        listingId: soldListingId,
        body: 'Sold item check',
      }),
    ).rejects.toThrow()

    // Concurrent start requests for same (listing, buyer) yield one single unique conversation
    const [r1, r2] = await Promise.all([
      services.startConversation(buyerBeta.actor, {
        listingId: publicListingA.id,
        body: 'Is this still available in Lahore?',
      }),
      services.startConversation(buyerBeta.actor, {
        listingId: publicListingA.id,
        body: 'Can I inspect tomorrow afternoon?',
      }),
    ])

    expect(r1.conversation.id).toBe(r2.conversation.id)

    // Distinct buyer gets a separate conversation on the same listing
    const gammaConv = await services.startConversation(buyerGamma.actor, {
      listingId: publicListingA.id,
      body: 'Interested as well!',
    })
    expect(gammaConv.conversation.id).not.toBe(r1.conversation.id)

    // Assert zero PII (email, phone, cnic) in DTO serialization
    const serialized = JSON.stringify(r1)
    expect(serialized).not.toContain(sellerAlpha.email)
    expect(serialized).not.toContain(buyerBeta.email)
    expect(serialized).not.toContain('cnic')
  })

  it('enforces central participant authorization (404 IDOR defense), unread tracking, SSE delivery isolation & catch-up', async () => {
    const detailBeta = await services.listOwnConversations(buyerBeta.actor)
    const convBeta = detailBeta.find((c) => c.listing.id === publicListingA.id)
    expect(convBeta).toBeDefined()
    const convId = convBeta!.id

    // Outsider (buyerGamma) cannot access, reply to, or mark read buyerBeta's conversation (always 404 NotFound)
    await expect(services.assertParticipant(convId, buyerGamma.actor)).rejects.toThrow(/not found/i)
    await expect(services.getConversationDetail(buyerGamma.actor, convId)).rejects.toThrow(
      /not found/i,
    )
    await expect(
      services.sendConversationMessage(buyerGamma.actor, convId, { body: 'Intrusion' }),
    ).rejects.toThrow(/not found/i)
    await expect(services.markConversationRead(buyerGamma.actor, convId)).rejects.toThrow(
      /not found/i,
    )

    // Even admin cannot read arbitrary conversation directly through messaging service
    await expect(services.getConversationDetail(adminActor, convId)).rejects.toThrow(/not found/i)

    // Listing conversations / fetching detail must NOT auto-mark read
    const sellerListBefore = await services.listOwnConversations(sellerAlpha.actor)
    const sellerConvBefore = sellerListBefore.find((c) => c.id === convId)
    expect(sellerConvBefore!.unreadCount).toBeGreaterThanOrEqual(2)

    await services.getConversationDetail(sellerAlpha.actor, convId)
    const sellerUnreadBeforeMark = await services.getUnreadMessageCount(sellerAlpha.actor)
    expect(sellerUnreadBeforeMark.unreadCount).toBeGreaterThanOrEqual(2)

    // Subscribe real-time listeners for seller, buyer, and non-participant outsider
    const sellerEvents: MessageBusEvent[] = []
    const buyerEvents: MessageBusEvent[] = []
    const outsiderEvents: MessageBusEvent[] = []

    const subSeller = messageBusMod.messageEventBus.subscribe(sellerAlpha.userId, (evt) => {
      sellerEvents.push(evt)
    })
    const subBuyer = messageBusMod.messageEventBus.subscribe(buyerBeta.userId, (evt) => {
      buyerEvents.push(evt)
    })
    const subOutsider = messageBusMod.messageEventBus.subscribe(buyerGamma.userId, (evt) => {
      outsiderEvents.push(evt)
    })

    try {
      // Explicit mark read clears seller unread count & notifies buyer via conversation.read
      const readRes = await services.markConversationRead(sellerAlpha.actor, convId)
      expect(readRes.markedCount).toBeGreaterThanOrEqual(2)

      const sellerListAfterRead = await services.listOwnConversations(sellerAlpha.actor)
      expect(sellerListAfterRead.find((c) => c.id === convId)?.unreadCount).toBe(0)

      expect(buyerEvents.some((e) => e.type === 'conversation.read' && e.conversationId === convId)).toBe(
        true,
      )
      expect(outsiderEvents.length).toBe(0)

      // Seller sends XSS payload -> persisted verbatim as plain text & pushed over SSE only to participants
      const xssText = '<script>alert("xss")</script> Meets at Gate 3'
      const sentMsg = await services.sendConversationMessage(sellerAlpha.actor, convId, {
        body: xssText,
      })
      expect(sentMsg.body).toBe(xssText)

      expect(
        buyerEvents.some(
          (e) =>
            e.type === 'message.created' &&
            e.message.id === sentMsg.id &&
            e.message.body === xssText,
        ),
      ).toBe(true)
      expect(
        sellerEvents.some((e) => e.type === 'message.created' && e.message.id === sentMsg.id),
      ).toBe(true)
      expect(outsiderEvents.length).toBe(0)

      // Catch-up query afterId returns missed messages exclusively in participated conversations
      const missedForBeta = await services.listMissedMessagesAfterId(buyerBeta.actor, {
        afterId: sentMsg.id - 1,
      })
      expect(missedForBeta.some((m) => m.id === sentMsg.id)).toBe(true)

      const missedForGamma = await services.listMissedMessagesAfterId(buyerGamma.actor, {
        afterId: sentMsg.id - 1,
      })
      expect(missedForGamma.some((m) => m.conversationId === convId)).toBe(false)
    } finally {
      subSeller.unsubscribe()
      subBuyer.unsubscribe()
      subOutsider.unsubscribe()
    }
  })

  it('enforces SSE connection limits, message validation, read-only sold lock & rate limits', async () => {
    const subs: Array<{ unsubscribe: () => void }> = []
    try {
      for (let i = 0; i < messageBusMod.MAX_SSE_CONNECTIONS_PER_USER; i += 1) {
        const sub = messageBusMod.messageEventBus.subscribe(floodUser.userId, () => undefined)
        expect(sub.accepted).toBe(true)
        subs.push(sub)
      }
      const rejected = messageBusMod.messageEventBus.subscribe(floodUser.userId, () => undefined)
      expect(rejected.accepted).toBe(false)
    } finally {
      for (const s of subs) s.unsubscribe()
    }
    expect(messageBusMod.messageEventBus.getActiveConnectionCount(floodUser.userId)).toBe(0)

    const conv = await services.startConversation(floodUser.actor, {
      listingId: publicListingB.id,
      body: 'Initial check on keyboard',
    })

    // Reject empty or >2000-char messages
    await expect(
      services.sendConversationMessage(floodUser.actor, conv.conversation.id, { body: '   ' }),
    ).rejects.toThrow()
    await expect(
      services.sendConversationMessage(floodUser.actor, conv.conversation.id, {
        body: 'x'.repeat(2001),
      }),
    ).rejects.toThrow()

    // Rate limit enforcement (30/min) on floodUser
    let hitRateLimit = false
    for (let i = 0; i < 35; i += 1) {
      try {
        await services.sendConversationMessage(floodUser.actor, conv.conversation.id, {
          body: `Burst message ${i}`,
        })
      } catch (err) {
        if (err instanceof services.RateLimitError) {
          hitRateLimit = true
          break
        }
        throw err
      }
    }
    expect(hitRateLimit).toBe(true)

    // Marking listing SOLD makes conversation read-only
    await services.updateApprovedListingNonMaterial(sellerAlpha.actor, publicListingB.id, {
      availability: 'SOLD',
    })
    const detailAfterSold = await services.getConversationDetail(
      sellerAlpha.actor,
      conv.conversation.id,
    )
    expect(detailAfterSold.conversation.isReadOnly).toBe(true)
    await expect(
      services.sendConversationMessage(sellerAlpha.actor, conv.conversation.id, {
        body: 'Can I still reply after sold?',
      }),
    ).rejects.toThrow(/sold|read-only/i)
  })

  it('implements user reporting rules, duplicate prevention, scoped admin conversation inspection & moderation actions', async () => {
    const betaConvs = await services.listOwnConversations(buyerBeta.actor)
    const convA = betaConvs.find((c) => c.listing.id === publicListingA.id)!
    const convGamma = (await services.listOwnConversations(buyerGamma.actor)).find(
      (c) => c.listing.id === publicListingA.id,
    )!

    // Validation & security guards on report submission
    await expect(
      services.submitReport(unverifiedUser.actor, {
        targetType: 'LISTING',
        targetId: publicListingA.id,
        reason: 'SCAM_OR_FRAUD',
        details: 'Unverified users should not be able to report items.',
      }),
    ).rejects.toThrow(/verification/i)

    // Self-reporting blocked
    await expect(
      services.submitReport(buyerBeta.actor, {
        targetType: 'USER',
        targetId: buyerBeta.userId,
        reason: 'OTHER',
        details: 'Attempted self-report test case.',
      }),
    ).rejects.toThrow(/own account/i)

    await expect(
      services.submitReport(sellerAlpha.actor, {
        targetType: 'LISTING',
        targetId: publicListingA.id,
        reason: 'MISLEADING_INFO',
        details: 'Attempted own listing report.',
      }),
    ).rejects.toThrow(/own listing/i)

    // Non-participant cannot report someone else's conversation (returns NotFound)
    await expect(
      services.submitReport(buyerGamma.actor, {
        targetType: 'CONVERSATION',
        targetId: convA.id,
        reason: 'HARASSMENT_OR_ABUSE',
        details: 'Trying to report a conversation I am not part of.',
      }),
    ).rejects.toThrow(/not found/i)

    // Valid reports across LISTING, USER, CONVERSATION
    const listingReport = await services.submitReport(buyerBeta.actor, {
      targetType: 'LISTING',
      targetId: publicListingA.id,
      reason: 'MISLEADING_INFO',
      details: 'Serial number on box looks tampered compared to photos.',
    })
    expect(listingReport.status).toBe('OPEN')

    // Duplicate active report on same target blocked with ConflictError
    await expect(
      services.submitReport(buyerBeta.actor, {
        targetType: 'LISTING',
        targetId: publicListingA.id,
        reason: 'SCAM_OR_FRAUD',
        details: 'Duplicate report while first one is still OPEN.',
      }),
    ).rejects.toThrow(/already have an open report/i)

    const convReport = await services.submitReport(buyerBeta.actor, {
      targetType: 'CONVERSATION',
      targetId: convA.id,
      reason: 'SCAM_OR_FRAUD',
      details: 'Asked for advance transfer before meetup inspection.',
    })

    // User report against buyerGamma (submitted by sellerAlpha)
    const userReport = await services.submitReport(sellerAlpha.actor, {
      targetType: 'USER',
      targetId: buyerGamma.userId,
      reason: 'HARASSMENT_OR_ABUSE',
      details: 'Sent abusive messages during negotiation.',
    })

    // Reporter list shows status without exposing moderator or internal user statuses
    const betaOwnReports = await services.listOwnReports(buyerBeta.actor)
    expect(betaOwnReports.length).toBeGreaterThanOrEqual(2)
    expect(JSON.stringify(betaOwnReports)).not.toContain(adminActor.email)

    // Admin stats reflect open & targeted counts
    const adminStats = await services.getAdminDashboardStats(adminActor)
    expect(adminStats.openReports).toBeGreaterThanOrEqual(3)
    expect(adminStats.reportedUsersCount).toBeGreaterThanOrEqual(1)
    expect(adminStats.reportedListingsCount).toBeGreaterThanOrEqual(1)

    // Queue sorts oldest open reports first
    const queue = await services.listAdminReports(adminActor, { status: 'OPEN' })
    expect(queue.items.length).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < queue.items.length; i += 1) {
      expect(new Date(queue.items[i - 1]!.createdAt).getTime()).toBeLessThanOrEqual(
        new Date(queue.items[i]!.createdAt).getTime(),
      )
    }

    // Scoped conversation view on CONVERSATION report: ONLY messages of convA, NEVER convGamma!
    await services.sendConversationMessage(buyerGamma.actor, convGamma.id, {
      body: 'GAMMA_SECRET_PRIVATE_MESSAGE_DO_NOT_LEAK',
    })
    const convReportDetail = await services.getAdminReportDetail(adminActor, convReport.id)
    expect(convReportDetail.targetConversation?.id).toBe(convA.id)
    const convDetailJson = JSON.stringify(convReportDetail)
    expect(convDetailJson).not.toContain('GAMMA_SECRET_PRIVATE_MESSAGE_DO_NOT_LEAK')

    // Listing report must NOT pull any conversation messages
    const listingReportDetail = await services.getAdminReportDetail(adminActor, listingReport.id)
    expect(listingReportDetail.targetConversation).toBeNull()

    // Admin workflow: START_REVIEW -> stale expectedStatus rejected -> DISMISS listing report
    const underReview = await services.reviewAdminReport(adminActor, listingReport.id, {
      action: 'START_REVIEW',
      expectedStatus: 'OPEN',
    })
    expect(underReview.status).toBe('REVIEWING')

    await expect(
      services.reviewAdminReport(adminActor, listingReport.id, {
        action: 'RESOLVE',
        expectedStatus: 'OPEN',
        resolutionNote: 'Stale status check',
      }),
    ).rejects.toThrow(/REVIEWING/i)

    // After dismissing, buyerBeta CAN report the same listing again cleanly; then admin executes REMOVE_LISTING
    const dismissed = await services.reviewAdminReport(adminActor, listingReport.id, {
      action: 'DISMISS',
      expectedStatus: 'REVIEWING',
      resolutionNote: 'Checked box label; no tampering found on first inspection.',
    })
    expect(dismissed.status).toBe('DISMISSED')

    const listingReportSecond = await services.submitReport(buyerBeta.actor, {
      targetType: 'LISTING',
      targetId: publicListingA.id,
      reason: 'COUNTERFEIT_OR_STOLEN',
      details: 'Follow-up report with proof of counterfeit serial sticker.',
    })
    const removedViaReport = await services.reviewAdminReport(adminActor, listingReportSecond.id, {
      action: 'REMOVE_LISTING',
      expectedStatus: 'OPEN',
      resolutionNote: 'Removed confirmed counterfeit hardware listing.',
    })
    expect(removedViaReport.status).toBe('RESOLVED')
    expect(removedViaReport.targetListing?.status).toBe('REMOVED')

    // Admin suspends reported user via userReport -> revokes sessions & disables SSE delivery
    const suspendedViaReport = await services.reviewAdminReport(adminActor, userReport.id, {
      action: 'SUSPEND_USER',
      expectedStatus: 'OPEN',
      resolutionNote: 'Suspended account for repeated buyer harassment.',
    })
    expect(suspendedViaReport.status).toBe('RESOLVED')
    expect(suspendedViaReport.targetUser?.accountStatus).toBe('SUSPENDED')

    const canDeliverAfterSuspend = await services.canDeliverConversationEvent(
      buyerGamma.userId,
      convGamma.id,
    )
    expect(canDeliverAfterSuspend).toBe(false)
    expect((await services.resolveSessionActor(buyerGamma.rawToken)).kind).toBe('anonymous')
  })
})
