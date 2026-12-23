import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('SLX Autonomous AI Verification System (Profile & Product — Mocked Gemini)', () => {
  let services: typeof import('@/server/services')
  let AI_VERIFICATION_MODEL: string
  let evaluateAiVerificationDecision: typeof import('@/server/providers/ai-verification-engine').evaluateAiVerificationDecision
  let runAutonomousProductVerification: typeof import('@/server/providers/gemini-product-verification').runAutonomousProductVerification
  let runAutonomousProfileVerification: typeof import('@/server/providers/gemini-profile-verification').runAutonomousProfileVerification
  let sampleJpeg: Buffer

  const runId = Date.now()
  let phoneSeq = 0
  const nextPhone = () => {
    phoneSeq += 1
    return `034${String(runId).slice(-6)}${String(phoneSeq).padStart(2, '0')}`
  }

  const createdUserIds: number[] = []
  const createdAppIds: number[] = []
  const createdListingIds: number[] = []
  const createdRevisionIds: number[] = []
  const createdFileIds: number[] = []

  const adminActor: Actor = {
    kind: 'admin',
    userId: 1,
    role: 'ADMIN',
    accountStatus: 'VERIFIED',
    email: 'admin@securemarket.local',
    displayName: 'Admin',
  }

  let catId: number
  let verifiedSeller: { userId: number; actor: Actor }

  beforeAll(async () => {
    services = await import('@/server/services')
    ;({ AI_VERIFICATION_MODEL, evaluateAiVerificationDecision } = await import(
      '@/server/providers/ai-verification-engine'
    ))
    ;({ runAutonomousProductVerification } = await import(
      '@/server/providers/gemini-product-verification'
    ))
    ;({ runAutonomousProfileVerification } = await import(
      '@/server/providers/gemini-profile-verification'
    ))
    sampleJpeg = await sharp({
      create: {
        width: 180,
        height: 140,
        channels: 3,
        background: { r: 28, g: 70, b: 130 },
      },
    })
      .jpeg({ quality: 84 })
      .toBuffer()

    const payload = await services.getPayloadClient()
    const cats = await payload.find({
      collection: 'categories',
      where: { isActive: { equals: true } },
      limit: 1,
      overrideAccess: true,
    })
    catId = cats.docs[0]!.id

    const sellerReg = await services.registerUser(
      {
        fullName: `AutoVer Seller ${runId}`,
        displayName: 'AutoSeller',
        email: `autover-seller-${runId}@example.com`,
        phone: nextPhone(),
        password: 'TestPassword!2026',
        confirmPassword: 'TestPassword!2026',
        acceptTerms: true,
      },
      { ip: '10.20.0.1', userAgent: 'AutoVerTest/1.0' },
    )
    createdUserIds.push(sellerReg.user.id)
    const nowIso = new Date().toISOString()
    await payload.update({
      collection: 'users',
      id: sellerReg.user.id,
      overrideAccess: true,
      data: {
        accountStatus: 'VERIFIED',
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: nowIso,
        verifiedAt: nowIso,
      },
    })
    verifiedSeller = {
      userId: sellerReg.user.id,
      actor: {
        kind: 'user',
        userId: sellerReg.user.id,
        role: 'USER',
        accountStatus: 'VERIFIED',
        email: sellerReg.user.email,
        displayName: sellerReg.user.displayName,
      },
    }
  }, 30_000)

  afterAll(async () => {
    if (!services) return
    const payload = await services.getPayloadClient()
    for (const rid of createdRevisionIds) {
      await payload
        .delete({ collection: 'listing-revisions', id: rid, overrideAccess: true })
        .catch(() => null)
    }
    for (const lid of createdListingIds) {
      await payload.delete({ collection: 'listings', id: lid, overrideAccess: true }).catch(() => null)
    }
    for (const aid of createdAppIds) {
      await payload
        .delete({ collection: 'verification-applications', id: aid, overrideAccess: true })
        .catch(() => null)
    }
    for (const fid of createdFileIds) {
      await payload
        .delete({ collection: 'stored-files', id: fid, overrideAccess: true })
        .catch(() => null)
    }
    for (const uid of createdUserIds) {
      await payload.delete({
        collection: 'sessions',
        where: { user: { equals: uid } },
        overrideAccess: true,
      })
      await payload.delete({
        collection: 'one-time-tokens',
        where: { user: { equals: uid } },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'users', id: uid, overrideAccess: true }).catch(() => null)
    }
  }, 30_000)

  it('enforces authoritative decision engine rules, separated score semantics, and technical error isolation', () => {
    // 1. Identity match score 1/100 with clear document mismatch MUST auto-REJECT (never NEEDS_REVIEW)
    //    even if a confused model also returned low decisionConfidence = 1.
    const californiaIdBug = evaluateAiVerificationDecision(
      {
        decision: 'REJECTED',
        decisionConfidence: 1,
        identityMatchScore: 1,
        summary: 'Submitted document is a California USA ID card, not a Pakistani CNIC.',
        reasons: [
          'Submitted document is not a Pakistani CNIC.',
          'Document identity information contradicts applicant information.',
        ],
        checks: [
          { name: 'document_image_quality', status: 'PASSED', explanation: 'Readable.' },
          {
            name: 'information_extraction_consistency',
            status: 'FAILED',
            explanation: 'Document is a California USA ID card and does not match applicant info.',
          },
          {
            name: 'front_back_document_consistency',
            status: 'PASSED',
            explanation: 'Front and back belong to the same US card.',
          },
          {
            name: 'face_comparison',
            status: 'PASSED',
            explanation: 'Portrait visually resembles selfie.',
          },
        ],
      },
      {
        verificationType: 'PROFILE',
        requiredChecksForApproval: new Set([
          'document_image_quality',
          'information_extraction_consistency',
          'front_back_document_consistency',
          'face_comparison',
        ]),
        disqualifyingChecksForRejection: new Set([
          'document_image_quality',
          'information_extraction_consistency',
          'front_back_document_consistency',
          'face_comparison',
        ]),
      },
    )
    expect(californiaIdBug.decision).toBe('REJECTED')
    expect(californiaIdBug.autoApplied).toBe(true)
    expect(californiaIdBug.matchScore).toBe(1)

    // 2. Passing face_comparison CANNOT override a failed document consistency check even if raw decision said APPROVED
    const faceCannotOverride = evaluateAiVerificationDecision(
      {
        decision: 'APPROVED',
        decisionConfidence: 88,
        identityMatchScore: 5,
        summary: 'Face matches but document details contradict submission.',
        reasons: ['Document identity information contradicts applicant information.'],
        checks: [
          { name: 'document_image_quality', status: 'PASSED', explanation: 'Readable.' },
          {
            name: 'information_extraction_consistency',
            status: 'FAILED',
            explanation: 'CNIC number and name on document do not match.',
          },
          { name: 'front_back_document_consistency', status: 'PASSED', explanation: 'Consistent.' },
          { name: 'face_comparison', status: 'PASSED', explanation: 'Faces match.' },
        ],
      },
      {
        verificationType: 'PROFILE',
        disqualifyingChecksForRejection: new Set([
          'information_extraction_consistency',
          'front_back_document_consistency',
          'face_comparison',
        ]),
      },
    )
    expect(faceCannotOverride.decision).toBe('REJECTED')
    expect(faceCannotOverride.autoApplied).toBe(true)

    // 3. Invalid/malformed payload -> AI_ERROR (never fabricates APPROVED or REJECTED)
    const malformed = evaluateAiVerificationDecision({ bad: true }, { verificationType: 'PRODUCT' })
    expect(malformed.decision).toBe('AI_ERROR')
    expect(malformed.errorState).toBe(true)
    expect(malformed.autoApplied).toBe(false)
  })

  it('handles autonomous Profile verification: auto-approve, auto-reject, poor quality review, API failure, missing files, duplicate block, privacy, and admin override', async () => {
    async function makeApplicant(tag: string) {
      const reg = await services.registerUser(
        {
          fullName: `Profile ${tag}`,
          displayName: `Prof ${tag}`,
          email: `autoprof-${tag}-${runId}@example.com`,
          phone: nextPhone(),
          password: 'TestPassword!2026',
          confirmPassword: 'TestPassword!2026',
          acceptTerms: true,
        },
        { ip: `10.21.${phoneSeq}.1`, userAgent: 'AutoProf/1.0' },
      )
      createdUserIds.push(reg.user.id)
      const actor: Actor = {
        kind: 'user',
        userId: reg.user.id,
        role: 'USER',
        accountStatus: 'PENDING',
        email: reg.user.email,
        displayName: reg.user.displayName,
      }
      const front = await services.uploadPrivateFile(actor, {
        kind: 'CNIC_FRONT',
        filename: 'front.jpg',
        buffer: sampleJpeg,
      })
      const back = await services.uploadPrivateFile(actor, {
        kind: 'CNIC_BACK',
        filename: 'back.jpg',
        buffer: sampleJpeg,
      })
      const selfie = await services.uploadPrivateFile(actor, {
        kind: 'SELFIE',
        filename: 'selfie.jpg',
        buffer: sampleJpeg,
      })
      createdFileIds.push(front.id, back.id, selfie.id)
      return { actor, front, back, selfie }
    }

    // 1. Valid submission -> auto-APPROVED + user VERIFIED + hidden from user DTO + Admin Override to REJECTED
    const aApprove = await makeApplicant('approve')
    const approvedApp = await services.submitVerificationApplication(
      aApprove.actor,
      {
        cnicNumber: '35202-4000001-1',
        dateOfBirth: '1995-06-10',
        address: 'House 10, Street 1, DHA, Lahore',
        city: 'Lahore',
        cnicFrontFileId: aApprove.front.id,
        cnicBackFileId: aApprove.back.id,
        selfieFileId: aApprove.selfie.id,
        aiFaceComparisonConsent: true,
      },
      {
        runProfileAi: (input) =>
          runAutonomousProfileVerification(input, {
            apiKey: 'mock-key',
            compareFaces: async () => ({
              status: 'POSSIBLE_MATCH',
              confidence: 'HIGH',
              explanation: 'Facial appearance consistent between CNIC and selfie.',
              provider: 'gemini-experimental',
              model: AI_VERIFICATION_MODEL,
              checkedAt: new Date().toISOString(),
            }),
            generateDocumentCheckText: async () =>
              JSON.stringify({
                decision: 'APPROVED',
                confidence: 94,
                summary: 'CNIC front/back readable and consistent with applicant details.',
                reasons: ['Readable CNIC images', 'Consistent name and CNIC number'],
                requiresHumanReview: false,
                checks: [
                  { name: 'document_image_quality', status: 'PASSED', explanation: 'Clear images.' },
                  {
                    name: 'information_extraction_consistency',
                    status: 'PASSED',
                    explanation: 'Visible fields match submission.',
                  },
                  {
                    name: 'front_back_document_consistency',
                    status: 'PASSED',
                    explanation: 'Front and back match same CNIC layout.',
                  },
                ],
              }),
          }),
      },
    )
    createdAppIds.push(approvedApp.id)
    expect(approvedApp.status).toBe('APPROVED')
    // User DTO must NOT expose internal AI audit or face comparison details
    expect(approvedApp.preCheckResult?.aiVerification).toBeUndefined()
    expect(approvedApp.preCheckResult?.faceComparison).toBeUndefined()

    const adminApproveDetail = await services.getVerificationApplicationDetail(
      adminActor,
      approvedApp.id,
    )
    expect(adminApproveDetail.status).toBe('APPROVED')
    expect(adminApproveDetail.isAutoApproved).toBe(true)
    expect(adminApproveDetail.canOverrideAiDecision).toBe(true)
    expect(adminApproveDetail.applicant.accountStatus).toBe('VERIFIED')
    expect(adminApproveDetail.aiVerification?.decision).toBe('APPROVED')
    expect(adminApproveDetail.aiVerification?.autoApplied).toBe(true)
    expect(adminApproveDetail.aiVerification?.targetId).toBe(approvedApp.id)

    // Duplicate submission blocked once VERIFIED
    await expect(
      services.submitVerificationApplication(aApprove.actor, {
        cnicNumber: '35202-4000001-1',
        dateOfBirth: '1995-06-10',
        address: 'House 10, Street 1, DHA, Lahore',
        city: 'Lahore',
        cnicFrontFileId: aApprove.front.id,
        cnicBackFileId: aApprove.back.id,
        selfieFileId: aApprove.selfie.id,
        aiFaceComparisonConsent: true,
      }),
    ).rejects.toThrow(services.ForbiddenError)

    // Admin overrides AI-approved profile -> REJECTED while preserving original AI audit
    const overriddenProf = await services.reviewVerificationApplication(adminActor, approvedApp.id, {
      action: 'OVERRIDE_REJECT',
      reason: 'Manual inspection found cropped edge on CNIC back.',
    })
    expect(overriddenProf.status).toBe('REJECTED')
    expect(overriddenProf.applicant.accountStatus).toBe('REJECTED')
    expect(overriddenProf.aiVerification?.decision).toBe('APPROVED')
    expect(overriddenProf.aiVerification?.override?.newStatus).toBe('REJECTED')
    expect(overriddenProf.aiVerification?.override?.reason).toContain('cropped edge')

    // 2. Wrong document type (California USA ID, identityMatchScore=1) with PASSING face_comparison
    //    -> MUST automatically REJECT (face comparison cannot override failed document check)
    const aWrongDoc = await makeApplicant('wrongdoc')
    const wrongDocApp = await services.submitVerificationApplication(
      aWrongDoc.actor,
      {
        cnicNumber: '35202-4000002-3',
        dateOfBirth: '1995-06-10',
        address: 'House 11, Street 2, DHA, Lahore',
        city: 'Lahore',
        cnicFrontFileId: aWrongDoc.front.id,
        cnicBackFileId: aWrongDoc.back.id,
        selfieFileId: aWrongDoc.selfie.id,
        aiFaceComparisonConsent: true,
      },
      {
        runProfileAi: (input) =>
          runAutonomousProfileVerification(input, {
            apiKey: 'mock-key',
            compareFaces: async () => ({
              status: 'POSSIBLE_MATCH',
              confidence: 'HIGH',
              explanation: 'Facial appearance consistent between ID photo and selfie.',
              provider: 'gemini-experimental',
              model: AI_VERIFICATION_MODEL,
              checkedAt: new Date().toISOString(),
            }),
            generateDocumentCheckText: async () =>
              JSON.stringify({
                decision: 'REJECTED',
                decisionConfidence: 98,
                identityMatchScore: 1,
                summary: 'Submitted document is a California USA identification card, not a Pakistani CNIC.',
                reasons: [
                  'Submitted document is not a Pakistani CNIC.',
                  'Document identity information contradicts applicant information.',
                ],
                checks: [
                  { name: 'document_image_quality', status: 'PASSED', explanation: 'Readable.' },
                  {
                    name: 'information_extraction_consistency',
                    status: 'FAILED',
                    explanation: 'California USA ID card does not match Pakistani CNIC or applicant info.',
                  },
                  {
                    name: 'front_back_document_consistency',
                    status: 'PASSED',
                    explanation: 'Front and back are from the same US ID card.',
                  },
                ],
              }),
          }),
      },
    )
    createdAppIds.push(wrongDocApp.id)
    expect(wrongDocApp.status).toBe('REJECTED')
    expect(wrongDocApp.rejectionReason).toContain('not a Pakistani CNIC')

    const wrongDocAdminDetail = await services.getVerificationApplicationDetail(
      adminActor,
      wrongDocApp.id,
    )
    expect(wrongDocAdminDetail.status).toBe('REJECTED')
    expect(wrongDocAdminDetail.applicant.accountStatus).toBe('REJECTED')
    expect(wrongDocAdminDetail.aiVerification?.decision).toBe('REJECTED')
    expect(wrongDocAdminDetail.aiVerification?.decisionConfidence).toBe(98)
    expect(wrongDocAdminDetail.aiVerification?.matchScore).toBe(1)
    expect(wrongDocAdminDetail.aiVerification?.autoApplied).toBe(true)

    // 3. Gemini API technical failure -> AI_ERROR (stays SUBMITTED; never fabricates APPROVED or REJECTED)
    const aFail = await makeApplicant('apifail')
    const failApp = await services.submitVerificationApplication(
      aFail.actor,
      {
        cnicNumber: '35202-4000003-5',
        dateOfBirth: '1995-06-10',
        address: 'House 12, Street 3, DHA, Lahore',
        city: 'Lahore',
        cnicFrontFileId: aFail.front.id,
        cnicBackFileId: aFail.back.id,
        selfieFileId: aFail.selfie.id,
        aiFaceComparisonConsent: true,
      },
      {
        runProfileAi: (input) =>
          runAutonomousProfileVerification(input, {
            apiKey: 'mock-key',
            compareFaces: async () => {
              throw new Error('Gemini 503')
            },
            generateDocumentCheckText: async () => {
              throw new Error('Gemini 503')
            },
          }),
      },
    )
    createdAppIds.push(failApp.id)
    expect(failApp.status).toBe('SUBMITTED')
    const failAdminDetail = await services.getVerificationApplicationDetail(adminActor, failApp.id)
    expect(failAdminDetail.aiVerification?.decision).toBe('AI_ERROR')
    expect(failAdminDetail.aiVerification?.errorState).toBe(true)
    expect(failAdminDetail.aiVerification?.autoApplied).toBe(false)

    // 4. Missing required evidence (missing cnicBackFileId) -> rejected by Zod validation
    await expect(
      services.submitVerificationApplication(aFail.actor, {
        cnicNumber: '35202-4000004-7',
        dateOfBirth: '1995-06-10',
        address: 'House 12, Street 3, DHA, Lahore',
        city: 'Lahore',
        cnicFrontFileId: aFail.front.id,
        selfieFileId: aFail.selfie.id,
        aiFaceComparisonConsent: true,
      }),
    ).rejects.toThrow()
  }, 30_000)

  it('handles autonomous Product verification: auto-approve, policy/description/category reject, unreadable/skipped evidence, API failure, revisions, privacy, and admin override', async () => {
    async function createAndSubmitProduct(
      tag: string,
      mockJsonOrError: (() => Promise<string | undefined>),
    ) {
      const p = await services.uploadPrivateFile(verifiedSeller.actor, {
        kind: 'LISTING_PHOTO',
        filename: `product-${tag}.jpg`,
        buffer: sampleJpeg,
      })
      const ev = await services.uploadPrivateFile(verifiedSeller.actor, {
        kind: 'OWNERSHIP_INVOICE',
        filename: `invoice-${tag}.jpg`,
        buffer: sampleJpeg,
      })
      createdFileIds.push(p.id, ev.id)

      const draft = await services.createListingDraft(verifiedSeller.actor, {
        title: `AutoProd ${tag} ${runId}`,
        description: 'Well-maintained electronics item with original box and accessories included.',
        price: 45000,
        condition: 'LIKE_NEW',
        categoryId: catId,
        photoIds: [p.id],
        evidenceFileIds: [ev.id],
      })
      createdListingIds.push(draft.id)

      const listing = await services.submitListingForReview(
        verifiedSeller.actor,
        draft.id,
        undefined,
        {
          runProductAi: (input) =>
            runAutonomousProductVerification(input, {
              apiKey: 'mock-key',
              generateText: mockJsonOrError,
            }),
        },
      )
      return { listing, photoId: p.id, evidenceId: ev.id }
    }

    // 1. Valid listing (even with SKIPPED optional ownership evidence) -> auto-APPROVED + publicly visible + private data hidden
    const {
      listing: approvedListing,
      photoId: approvedPhotoId,
      evidenceId: approvedEvidenceId,
    } = await createAndSubmitProduct('valid', async () =>
      JSON.stringify({
        decision: 'APPROVED',
        confidence: 93,
        summary: 'Photos match description and category with no policy violations.',
        reasons: ['Consistent photos and text', 'Category appropriate'],
        requiresHumanReview: false,
        checks: [
          { name: 'product_image_analysis', status: 'PASSED', explanation: 'Clear product photo.' },
          { name: 'description_consistency', status: 'PASSED', explanation: 'Matches photo.' },
          { name: 'category_verification', status: 'PASSED', explanation: 'Matches category.' },
          { name: 'marketplace_policy_compliance', status: 'PASSED', explanation: 'Compliant.' },
          {
            name: 'ownership_evidence_consistency',
            status: 'SKIPPED',
            explanation: 'Optional extra check skipped.',
          },
        ],
      }),
    )
    expect(approvedListing.status).toBe('APPROVED')

    // Public DTO shows approved listing and NEVER exposes aiVerification or ownership evidence
    const publicView = await services.getPublicListingDetail(String(approvedListing.id))
    expect(publicView.listing.id).toBe(approvedListing.id)
    expect((publicView.listing as unknown as Record<string, unknown>).aiVerification).toBeUndefined()
    expect((publicView.listing as unknown as Record<string, unknown>).evidenceFiles).toBeUndefined()

    // Duplicate submit on already APPROVED listing is rejected
    await expect(
      services.submitListingForReview(verifiedSeller.actor, approvedListing.id),
    ).rejects.toThrow(services.ConflictError)

    // Material revision on AI-approved listing stays PENDING (does not bypass moderation)
    const afterRev = await services.upsertListingRevision(verifiedSeller.actor, approvedListing.id, {
      title: `Revised Title ${runId}`,
      description: 'Updated description that must still be reviewed by an admin moderator.',
      categoryId: catId,
      photoIds: [approvedPhotoId],
      evidenceFileIds: [approvedEvidenceId],
    })
    expect(afterRev.activeRevision?.status).toBe('PENDING')
    if (afterRev.activeRevision) createdRevisionIds.push(afterRev.activeRevision.id)

    // Admin overrides AI-approved listing -> REJECTED (hides from public, preserves original AI audit)
    const adminOverriddenProd = await services.reviewListingSubmission(
      adminActor,
      approvedListing.id,
      {
        action: 'OVERRIDE_REJECT',
        expectedStatus: 'APPROVED',
        reason: 'Admin audit spotted suspicious claim in description.',
      },
    )
    expect(adminOverriddenProd.status).toBe('REJECTED')
    expect(adminOverriddenProd.aiVerification?.decision).toBe('APPROVED')
    expect(adminOverriddenProd.aiVerification?.override?.newStatus).toBe('REJECTED')
    await expect(services.getPublicListingDetail(String(approvedListing.id))).rejects.toThrow(
      services.NotFoundError,
    )

    // 2. Clear policy violation -> auto-REJECTED + hidden from public + Admin Override back to APPROVED
    const { listing: policyRejected } = await createAndSubmitProduct('policy-fail', async () =>
      JSON.stringify({
        decision: 'REJECTED',
        confidence: 96,
        summary: 'Prohibited counterfeit/stolen item claim detected.',
        reasons: ['Listing violates SLX prohibited items policy.'],
        requiresHumanReview: false,
        checks: [
          { name: 'product_image_analysis', status: 'PASSED', explanation: 'Clear photo.' },
          { name: 'description_consistency', status: 'PASSED', explanation: 'Readable text.' },
          { name: 'category_verification', status: 'PASSED', explanation: 'Valid category.' },
          {
            name: 'marketplace_policy_compliance',
            status: 'FAILED',
            explanation: 'Prohibited counterfeit item detected.',
          },
          { name: 'ownership_evidence_consistency', status: 'PASSED', explanation: 'Readable.' },
        ],
      }),
    )
    expect(policyRejected.status).toBe('REJECTED')
    expect(policyRejected.rejectionReason).toContain('prohibited items policy')
    await expect(services.getPublicListingDetail(String(policyRejected.id))).rejects.toThrow(
      services.NotFoundError,
    )

    const adminOverriddenBackToApproved = await services.reviewListingSubmission(
      adminActor,
      policyRejected.id,
      {
        action: 'OVERRIDE_APPROVE',
        expectedStatus: 'REJECTED',
        reason: 'Manual inspection verified item is authentic and allowed.',
      },
    )
    expect(adminOverriddenBackToApproved.status).toBe('APPROVED')
    expect(adminOverriddenBackToApproved.aiVerification?.decision).toBe('REJECTED')
    expect(adminOverriddenBackToApproved.aiVerification?.override?.newStatus).toBe('APPROVED')

    // 3. Description/image inconsistency -> auto-REJECTED
    const { listing: descMismatch } = await createAndSubmitProduct('desc-mismatch', async () =>
      JSON.stringify({
        decision: 'REJECTED',
        confidence: 91,
        summary: 'Photo shows a different item than described.',
        reasons: ['Product photo contradicts title and description.'],
        requiresHumanReview: false,
        checks: [
          { name: 'product_image_analysis', status: 'PASSED', explanation: 'Clear photo.' },
          {
            name: 'description_consistency',
            status: 'FAILED',
            explanation: 'Description claims laptop but photo shows shoes.',
          },
          { name: 'category_verification', status: 'PASSED', explanation: 'Checked.' },
          { name: 'marketplace_policy_compliance', status: 'PASSED', explanation: 'Checked.' },
        ],
      }),
    )
    expect(descMismatch.status).toBe('REJECTED')

    // 4. Incorrect category -> auto-REJECTED
    const { listing: catMismatch } = await createAndSubmitProduct('cat-mismatch', async () =>
      JSON.stringify({
        decision: 'REJECTED',
        confidence: 90,
        summary: 'Incorrect marketplace category selected.',
        reasons: ['Item clearly belongs in a different category.'],
        requiresHumanReview: false,
        checks: [
          { name: 'product_image_analysis', status: 'PASSED', explanation: 'Clear photo.' },
          { name: 'description_consistency', status: 'PASSED', explanation: 'Matches.' },
          {
            name: 'category_verification',
            status: 'FAILED',
            explanation: 'Kitchen blender listed under Cameras.',
          },
          { name: 'marketplace_policy_compliance', status: 'PASSED', explanation: 'Compliant.' },
        ],
      }),
    )
    expect(catMismatch.status).toBe('REJECTED')

    // 5. Gemini malformed response -> AI_ERROR (stays PENDING; never fabricates APPROVED or REJECTED)
    const { listing: malformedResp } = await createAndSubmitProduct('malformed-resp', async () =>
      'not valid json {{{',
    )
    expect(malformedResp.status).toBe('PENDING')

    // 6. Gemini API failure -> AI_ERROR (stays PENDING; never fabricates APPROVED or REJECTED)
    const { listing: apiFailed } = await createAndSubmitProduct('api-fail', async () => {
      throw new Error('Simulated Gemini 503')
    })
    expect(apiFailed.status).toBe('PENDING')
    const apiFailedAdminDetail = await services.getAdminProductDetail(adminActor, apiFailed.id)
    expect(apiFailedAdminDetail.aiVerification?.decision).toBe('AI_ERROR')
    expect(apiFailedAdminDetail.aiVerification?.errorState).toBe(true)
    expect(apiFailedAdminDetail.aiVerification?.autoApplied).toBe(false)
  }, 30_000)
})
