import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compareFacesWithGemini,
  GEMINI_FACE_COMPARISON_MODEL,
} from '@/server/providers/gemini-face-comparison'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Gemini AI Face Comparison (Mocked)', () => {
  let sampleJpeg: Buffer
  let services: typeof import('@/server/services')

  const runId = Date.now()
  let phoneSeq = 0
  const nextPhone = () => {
    phoneSeq += 1
    return `037${String(runId).slice(-6)}${String(phoneSeq).padStart(2, '0')}`
  }

  const createdUserIds: number[] = []
  const createdAppIds: number[] = []
  const createdFileIds: number[] = []

  beforeAll(async () => {
    services = await import('@/server/services')
    sampleJpeg = await sharp({
      create: {
        width: 160,
        height: 160,
        channels: 3,
        background: { r: 30, g: 64, b: 120 },
      },
    })
      .jpeg({ quality: 85 })
      .toBuffer()
  }, 30_000)

  afterAll(async () => {
    if (!services) return
    const payload = await services.getPayloadClient()
    for (const appId of createdAppIds) {
      await payload
        .delete({ collection: 'verification-applications', id: appId, overrideAccess: true })
        .catch(() => null)
    }
    for (const fileId of createdFileIds) {
      await payload
        .delete({ collection: 'stored-files', id: fileId, overrideAccess: true })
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

  it('parses a POSSIBLE_MATCH structured response from Gemini', async () => {
    const result = await compareFacesWithGemini(
      {
        cnicFrontBuffer: sampleJpeg,
        cnicFrontMimeType: 'image/jpeg',
        selfieBuffer: sampleJpeg,
        selfieMimeType: 'image/jpeg',
      },
      {
        apiKey: 'mock-key',
        generateText: async (params) => {
          expect(params.model).toBe(GEMINI_FACE_COMPARISON_MODEL)
          expect(params.cnicFrontMimeType).toBe('image/jpeg')
          expect(params.selfieMimeType).toBe('image/jpeg')
          expect(params.cnicFrontBase64.length).toBeGreaterThan(20)
          expect(params.selfieBase64.length).toBeGreaterThan(20)
          return JSON.stringify({
            status: 'POSSIBLE_MATCH',
            confidence: 'HIGH',
            explanation: 'Visible facial proportions and features appear consistent across both photos.',
          })
        },
      },
    )

    expect(result.status).toBe('POSSIBLE_MATCH')
    expect(result.confidence).toBe('HIGH')
    expect(result.explanation).toContain('consistent')
    expect(result.provider).toBe('gemini-experimental')
  })

  it('parses a POSSIBLE_MISMATCH structured response from Gemini', async () => {
    const result = await compareFacesWithGemini(
      {
        cnicFrontBuffer: sampleJpeg,
        cnicFrontMimeType: 'image/jpeg',
        selfieBuffer: sampleJpeg,
        selfieMimeType: 'image/jpeg',
      },
      {
        apiKey: 'mock-key',
        generateText: async () =>
          JSON.stringify({
            status: 'POSSIBLE_MISMATCH',
            confidence: 'MEDIUM',
            explanation: 'The visible facial structure in the selfie appears different from the ID portrait.',
          }),
      },
    )

    expect(result.status).toBe('POSSIBLE_MISMATCH')
    expect(result.confidence).toBe('MEDIUM')
    expect(result.explanation).toContain('different')
  })

  it('parses an INCONCLUSIVE structured response from Gemini', async () => {
    const result = await compareFacesWithGemini(
      {
        cnicFrontBuffer: sampleJpeg,
        cnicFrontMimeType: 'image/jpeg',
        selfieBuffer: sampleJpeg,
        selfieMimeType: 'image/jpeg',
      },
      {
        apiKey: 'mock-key',
        generateText: async () =>
          JSON.stringify({
            status: 'INCONCLUSIVE',
            confidence: 'LOW',
            explanation: 'No clear face could be seen in one or both uploaded images.',
          }),
      },
    )

    expect(result.status).toBe('INCONCLUSIVE')
    expect(result.confidence).toBe('LOW')
    expect(result.explanation).toContain('No clear face')
  })

  it('gracefully returns UNAVAILABLE when GEMINI_API_KEY is missing', async () => {
    const previousKey = process.env.GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    try {
      const result = await compareFacesWithGemini(
        {
          cnicFrontBuffer: sampleJpeg,
          cnicFrontMimeType: 'image/jpeg',
          selfieBuffer: sampleJpeg,
          selfieMimeType: 'image/jpeg',
        },
        { apiKey: '' },
      )

      expect(result.status).toBe('UNAVAILABLE')
      expect(result.confidence).toBe('UNKNOWN')
      expect(result.explanation).toMatch(/not configured/i)
    } finally {
      if (previousKey !== undefined) {
        process.env.GEMINI_API_KEY = previousKey
      }
    }
  })

  it('gracefully returns UNAVAILABLE when the Gemini API throws an error', async () => {
    const result = await compareFacesWithGemini(
      {
        cnicFrontBuffer: sampleJpeg,
        cnicFrontMimeType: 'image/jpeg',
        selfieBuffer: sampleJpeg,
        selfieMimeType: 'image/jpeg',
      },
      {
        apiKey: 'mock-key',
        generateText: async () => {
          throw new Error('Simulated 503 upstream failure')
        },
      },
    )

    expect(result.status).toBe('UNAVAILABLE')
    expect(result.confidence).toBe('UNKNOWN')
    expect(result.explanation).toBe('AI comparison could not be completed.')
  })

  it('gracefully returns UNAVAILABLE when Gemini returns malformed or out-of-schema output', async () => {
    const nonJson = await compareFacesWithGemini(
      {
        cnicFrontBuffer: sampleJpeg,
        cnicFrontMimeType: 'image/jpeg',
        selfieBuffer: sampleJpeg,
        selfieMimeType: 'image/jpeg',
      },
      {
        apiKey: 'mock-key',
        generateText: async () => 'not valid json {{{',
      },
    )
    expect(nonJson.status).toBe('UNAVAILABLE')
    expect(nonJson.confidence).toBe('UNKNOWN')

    const wrongSchema = await compareFacesWithGemini(
      {
        cnicFrontBuffer: sampleJpeg,
        cnicFrontMimeType: 'image/jpeg',
        selfieBuffer: sampleJpeg,
        selfieMimeType: 'image/jpeg',
      },
      {
        apiKey: 'mock-key',
        generateText: async () =>
          JSON.stringify({
            status: 'DEFINITE_MATCH_100',
            confidence: 'SUPER',
            explanation: 'Invalid enum values',
          }),
      },
    )
    expect(wrongSchema.status).toBe('UNAVAILABLE')
    expect(wrongSchema.confidence).toBe('UNKNOWN')
  })

  it('allows verification submission to succeed when Gemini is unavailable, stores result for admin, and hides it from user DTO', async () => {
    const adminActor: Actor = {
      kind: 'admin',
      userId: 1,
      role: 'ADMIN',
      accountStatus: 'VERIFIED',
      email: 'admin@securemarket.local',
      displayName: 'Admin',
    }

    async function makeApplicant(tag: string) {
      const reg = await services.registerUser(
        {
          fullName: `Gemini Test ${tag}`,
          displayName: `GTest ${tag}`,
          email: `gemini-${tag}-${runId}@example.com`,
          phone: nextPhone(),
          password: 'TestPassword!2026',
          confirmPassword: 'TestPassword!2026',
          acceptTerms: true,
        },
        { ip: `10.12.${phoneSeq}.1`, userAgent: 'GeminiTest/1.0' },
      )
      createdUserIds.push(reg.user.id)
      const payload = await services.getPayloadClient()
      const nowIso = new Date().toISOString()
      await payload.update({
        collection: 'users',
        id: reg.user.id,
        overrideAccess: true,
        data: { emailVerifiedAt: nowIso, phoneVerifiedAt: nowIso },
      })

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
        filename: 'cnic-front.jpg',
        buffer: sampleJpeg,
      })
      const back = await services.uploadPrivateFile(actor, {
        kind: 'CNIC_BACK',
        filename: 'cnic-back.jpg',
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

    // Case A: Consent given, but Gemini fails -> submission still succeeds with UNAVAILABLE saved for admin
    const a1 = await makeApplicant('unavailable')
    const submittedA1 = await services.submitVerificationApplication(
      a1.actor,
      {
        cnicNumber: '35202-1111111-1',
        dateOfBirth: '1998-04-12',
        address: 'House 10, Street 2, Gulberg, Lahore',
        city: 'Lahore',
        cnicFrontFileId: a1.front.id,
        cnicBackFileId: a1.back.id,
        selfieFileId: a1.selfie.id,
        aiFaceComparisonConsent: true,
      },
      {
        compareFaces: async () => {
          throw new Error('Simulated Gemini outage')
        },
      },
    )
    createdAppIds.push(submittedA1.id)
    expect(submittedA1.status).toBe('SUBMITTED')
    // User-facing DTO must not expose internal AI face comparison details
    expect(submittedA1.preCheckResult?.faceComparison).toBeUndefined()

    const adminDetailA1 = await services.getVerificationApplicationDetail(adminActor, submittedA1.id)
    expect(adminDetailA1.preCheckResult?.faceComparison?.status).toBe('UNAVAILABLE')
    expect(adminDetailA1.preCheckResult?.faceComparison?.confidence).toBe('UNKNOWN')
    expect(adminDetailA1.preCheckResult?.faceComparison?.explanation).toBe(
      'AI comparison could not be completed.',
    )

    // Case B: Consent NOT given -> Gemini is never invoked
    const a2 = await makeApplicant('no-consent')
    let called = false
    const submittedA2 = await services.submitVerificationApplication(
      a2.actor,
      {
        cnicNumber: '35202-2222222-3',
        dateOfBirth: '1997-08-20',
        address: 'House 20, Street 5, F-8, Islamabad',
        city: 'Islamabad',
        cnicFrontFileId: a2.front.id,
        cnicBackFileId: a2.back.id,
        selfieFileId: a2.selfie.id,
        aiFaceComparisonConsent: false,
      },
      {
        compareFaces: async () => {
          called = true
          return {
            status: 'POSSIBLE_MATCH',
            confidence: 'HIGH',
            explanation: 'Should not have been called.',
            provider: 'gemini-experimental',
            model: GEMINI_FACE_COMPARISON_MODEL,
            checkedAt: new Date().toISOString(),
          }
        },
      },
    )
    createdAppIds.push(submittedA2.id)
    expect(called).toBe(false)
    expect(submittedA2.status).toBe('SUBMITTED')
    expect(submittedA2.preCheckResult?.faceComparison).toBeUndefined()

    const adminDetailA2 = await services.getVerificationApplicationDetail(adminActor, submittedA2.id)
    expect(adminDetailA2.preCheckResult?.faceComparison?.status).toBe('UNAVAILABLE')
    expect(adminDetailA2.preCheckResult?.faceComparison?.explanation).toMatch(/consent/i)
  })
})
