import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  GEMINI_LISTING_MODEL,
  generateListingWithGemini,
} from '@/server/providers/gemini-listing-generator'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

let mockedSessionToken: string | null = null
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'sm_session' && mockedSessionToken ? { name, value: mockedSessionToken } : undefined,
  }),
}))

describe('AI Listing Generator (Mocked Gemini)', () => {
  let services: typeof import('@/server/services')
  let aiGenerateRoute: typeof import('@/app/api/listings/ai-generate/route')
  let sampleJpeg: Buffer

  const runId = Date.now()
  let phoneSeq = 0
  const nextPhone = () => {
    phoneSeq += 1
    return `036${String(runId).slice(-6)}${String(phoneSeq).padStart(2, '0')}`
  }

  const createdUserIds: number[] = []
  const createdFileIds: number[] = []

  let sellerA: { userId: number; actor: Actor; rawToken: string }
  let sellerB: { userId: number; actor: Actor; rawToken: string }
  let unverifiedUser: { userId: number; actor: Actor; rawToken: string }
  let sellerAPhoto1Id: number
  let sellerAPhoto2Id: number
  let sellerACnicId: number
  let sellerBPhotoId: number
  let firstCategoryId: number

  beforeAll(async () => {
    services = await import('@/server/services')
    aiGenerateRoute = await import('@/app/api/listings/ai-generate/route')

    sampleJpeg = await sharp({
      create: {
        width: 160,
        height: 120,
        channels: 3,
        background: { r: 22, g: 78, b: 128 },
      },
    })
      .jpeg({ quality: 84 })
      .toBuffer()

    const payload = await services.getPayloadClient()

    async function makeUser(tag: string, verified: boolean) {
      const reg = await services.registerUser(
        {
          fullName: `AiList ${tag}`,
          displayName: `AL ${tag}`,
          email: `ailist-${tag}-${runId}@example.com`,
          phone: nextPhone(),
          password: 'TestPassword!2026',
          confirmPassword: 'TestPassword!2026',
          acceptTerms: true,
        },
        { ip: `10.14.${phoneSeq}.1`, userAgent: 'AiListingTest/1.0' },
      )
      createdUserIds.push(reg.user.id)
      const nowIso = new Date().toISOString()
      if (verified) {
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
      const actor: Actor = {
        kind: 'user',
        userId: reg.user.id,
        role: 'USER',
        accountStatus: verified ? 'VERIFIED' : 'PENDING',
        email: reg.user.email,
        displayName: reg.user.displayName,
      }
      return { userId: reg.user.id, actor, rawToken: reg.rawToken }
    }

    sellerA = await makeUser('sellerA', true)
    sellerB = await makeUser('sellerB', true)
    unverifiedUser = await makeUser('pending', false)

    const p1 = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'headphones-1.jpg',
      buffer: sampleJpeg,
    })
    const p2 = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'headphones-2.jpg',
      buffer: sampleJpeg,
    })
    const cnic = await services.uploadPrivateFile(sellerA.actor, {
      kind: 'CNIC_FRONT',
      filename: 'specimen-cnic.jpg',
      buffer: sampleJpeg,
    })
    const pB = await services.uploadPrivateFile(sellerB.actor, {
      kind: 'LISTING_PHOTO',
      filename: 'other-seller.jpg',
      buffer: sampleJpeg,
    })

    sellerAPhoto1Id = p1.id
    sellerAPhoto2Id = p2.id
    sellerACnicId = cnic.id
    sellerBPhotoId = pB.id
    createdFileIds.push(p1.id, p2.id, cnic.id, pB.id)

    const cats = await services.listSelectableCategories(sellerA.actor)
    expect(cats.length).toBeGreaterThan(0)
    firstCategoryId = cats[0]!.id
  }, 30_000)

  afterAll(async () => {
    mockedSessionToken = null
    if (!services) return
    const payload = await services.getPayloadClient()
    for (const fid of createdFileIds) {
      await payload.delete({ collection: 'stored-files', id: fid, overrideAccess: true }).catch(() => null)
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

  it('generates a validated listing draft without saving or publishing any listing', async () => {
    const payload = await services.getPayloadClient()
    const beforeCount = await payload.count({ collection: 'listings', overrideAccess: true })

    const draft = await services.generateListingDraftFromPhotos(
      sellerA.actor,
      { photoIds: [sellerAPhoto1Id, sellerAPhoto2Id] },
      {
        generateDraft: async (input) => {
          expect(input.images).toHaveLength(2)
          expect(input.images[0]?.mimeType).toBe('image/jpeg')
          return generateListingWithGemini(input, {
            apiKey: 'mock-key',
            generateText: async (params) => {
              expect(params.model).toBe(GEMINI_LISTING_MODEL)
              expect(params.images).toHaveLength(2)
              return JSON.stringify({
                title: 'Over-Ear Wireless Headphones with Carrying Case',
                description:
                  'Clean over-ear wireless headphones shown with a dark zippered carrying case. Exterior finish looks well kept with minimal visible wear.',
                suggestedCategoryId: firstCategoryId,
                suggestedCondition: 'LIKE_NEW',
                highlights: [
                  'Over-ear cushioned earcups',
                  'Includes dark protective carrying case',
                  'Clean exterior with minimal visible wear',
                ],
              })
            },
          })
        },
      },
    )

    expect(draft.title).toBe('Over-Ear Wireless Headphones with Carrying Case')
    expect(draft.description).toContain('carrying case')
    expect(draft.suggestedCategoryId).toBe(firstCategoryId)
    expect(draft.suggestedCondition).toBe('LIKE_NEW')
    expect(draft.highlights).toHaveLength(3)

    // Verify AI generation never creates or publishes a listing in the database
    const afterCount = await payload.count({ collection: 'listings', overrideAccess: true })
    expect(afterCount.totalDocs).toBe(beforeCount.totalDocs)
  })

  it('normalizes invalid category and condition suggestions from Gemini to null', async () => {
    const result = await generateListingWithGemini(
      {
        images: [{ buffer: sampleJpeg, mimeType: 'image/jpeg' }],
        categories: [{ id: firstCategoryId, name: 'Electronics & Laptops' }],
      },
      {
        apiKey: 'mock-key',
        generateText: async () =>
          JSON.stringify({
            title: 'Compact Silver Laptop',
            description: 'Clean compact laptop photographed from the top lid and keyboard deck.',
            suggestedCategoryId: 999999,
            suggestedCondition: 'MINT_SEALED_INVALID',
            highlights: ['Compact silver chassis', 'Clean keyboard deck'],
          }),
      },
    )

    expect(result.title).toBe('Compact Silver Laptop')
    expect(result.suggestedCategoryId).toBeNull()
    expect(result.suggestedCondition).toBeNull()
    expect(result.highlights).toEqual(['Compact silver chassis', 'Clean keyboard deck'])
  })

  it('rejects unauthenticated, unverified, cross-origin, unauthorized-file, and invalid-image requests', async () => {
    // 1. Unauthenticated route call -> 401
    mockedSessionToken = null
    const anonRes = await aiGenerateRoute.POST(
      new Request('http://localhost:3000/api/listings/ai-generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ photoIds: [sellerAPhoto1Id] }),
      }),
    )
    expect(anonRes.status).toBe(401)

    // 2. Cross-origin CSRF -> 403
    mockedSessionToken = sellerA.rawToken
    const csrfRes = await aiGenerateRoute.POST(
      new Request('http://localhost:3000/api/listings/ai-generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
        body: JSON.stringify({ photoIds: [sellerAPhoto1Id] }),
      }),
    )
    expect(csrfRes.status).toBe(403)

    // 3. Unverified user -> ForbiddenError
    await expect(
      services.generateListingDraftFromPhotos(unverifiedUser.actor, {
        photoIds: [sellerAPhoto1Id],
      }),
    ).rejects.toThrow(services.ForbiddenError)

    // 4. Missing product images -> ValidationError
    await expect(
      services.generateListingDraftFromPhotos(sellerA.actor, { photoIds: [] }),
    ).rejects.toThrow(services.ValidationError)

    // 5. More than 3 images -> ValidationError
    await expect(
      services.generateListingDraftFromPhotos(sellerA.actor, {
        photoIds: [1, 2, 3, 4],
      }),
    ).rejects.toThrow(services.ValidationError)

    // 6. Unauthorized access to another seller's image -> ForbiddenError
    await expect(
      services.generateListingDraftFromPhotos(sellerA.actor, {
        photoIds: [sellerBPhotoId],
      }),
    ).rejects.toThrow(services.ForbiddenError)

    // 7. Non-product image (CNIC_FRONT) -> ValidationError
    await expect(
      services.generateListingDraftFromPhotos(sellerA.actor, {
        photoIds: [sellerACnicId],
      }),
    ).rejects.toThrow(services.ValidationError)

    // 8. Non-existent photo ID -> ValidationError
    await expect(
      services.generateListingDraftFromPhotos(sellerA.actor, {
        photoIds: [987654321],
      }),
    ).rejects.toThrow(services.ValidationError)
  })

  it('handles invalid Gemini responses, missing API key, API failures, and quota exhaustion safely', async () => {
    const baseInput = {
      images: [{ buffer: sampleJpeg, mimeType: 'image/jpeg' }],
      categories: [{ id: firstCategoryId, name: 'Electronics & Laptops' }],
    }

    // Missing API key
    const prevKey = process.env.GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    try {
      await expect(generateListingWithGemini(baseInput, { apiKey: '' })).rejects.toThrow(
        services.AppError,
      )
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey
    }

    // Malformed JSON
    await expect(
      generateListingWithGemini(baseInput, {
        apiKey: 'mock-key',
        generateText: async () => '{broken json',
      }),
    ).rejects.toThrow(/unreadable response/i)

    // Schema mismatch (missing required title/description)
    await expect(
      generateListingWithGemini(baseInput, {
        apiKey: 'mock-key',
        generateText: async () => JSON.stringify({ title: 'x', description: 'short' }),
      }),
    ).rejects.toThrow(/incomplete listing draft/i)

    // Generic Gemini API failure
    await expect(
      generateListingWithGemini(baseInput, {
        apiKey: 'mock-key',
        generateText: async () => {
          throw new Error('Upstream 500 error')
        },
      }),
    ).rejects.toThrow(/could not be completed/i)

    // Quota exhaustion (429 / RESOURCE_EXHAUSTED) -> RateLimitError
    await expect(
      generateListingWithGemini(baseInput, {
        apiKey: 'mock-key',
        generateText: async () => {
          const err = new Error('429 RESOURCE_EXHAUSTED: Quota exceeded') as Error & {
            status?: number
          }
          err.status = 429
          throw err
        },
      }),
    ).rejects.toThrow(services.RateLimitError)
  })

  it('enforces per-user rate limiting on AI listing generation', async () => {
    const mockSuccess = async () => ({
      title: 'Rate Limit Test Item',
      description: 'Valid description for rate limit test item.',
      suggestedCategoryId: firstCategoryId,
      suggestedCondition: 'GOOD' as const,
      highlights: ['Clean exterior'],
    })

    // sellerB has not consumed any AI generation quota yet -> 10 calls succeed, 11th is rate-limited
    for (let i = 0; i < 10; i += 1) {
      const out = await services.generateListingDraftFromPhotos(
        sellerB.actor,
        { photoIds: [sellerBPhotoId] },
        { generateDraft: mockSuccess },
      )
      expect(out.title).toBe('Rate Limit Test Item')
    }

    await expect(
      services.generateListingDraftFromPhotos(
        sellerB.actor,
        { photoIds: [sellerBPhotoId] },
        { generateDraft: mockSuccess },
      ),
    ).rejects.toThrow(services.RateLimitError)
  })
})
