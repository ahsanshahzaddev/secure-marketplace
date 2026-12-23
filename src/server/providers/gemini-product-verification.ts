import { GoogleGenAI, Type } from '@google/genai'
import { z } from 'zod'
import {
  AI_VERIFICATION_MODEL,
  evaluateAiVerificationDecision,
  makeAiErrorAuditRecord,
  type AiVerificationAuditRecord,
} from './ai-verification-engine'

const PRODUCT_AI_TIMEOUT_MS = 25_000
const SUPPORTED_PRODUCT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])

const PRODUCT_REQUIRED_CHECKS = new Set([
  'product_image_analysis',
  'description_consistency',
  'category_verification',
  'marketplace_policy_compliance',
])

const PRODUCT_DISQUALIFYING_CHECKS = new Set([
  'product_image_analysis',
  'description_consistency',
  'category_verification',
  'marketplace_policy_compliance',
  'ownership_evidence_consistency',
])

export interface ProductAiFileInput {
  buffer: Buffer
  mimeType: string
  kind: string
}

export interface RunProductAiVerificationInput {
  listingId: number
  title: string
  description: string
  pricePkr: number
  condition: string
  categoryName: string
  availableCategories: string[]
  serialNumber?: string
  ownershipNotes?: string
  productPhotos: ProductAiFileInput[]
  evidenceFiles: ProductAiFileInput[]
}

export interface RunProductAiVerificationOptions {
  apiKey?: string
  timeoutMs?: number
  /**
   * Optional test hook allowing automated tests to mock the Gemini response
   * without making real network calls.
   */
  generateText?: (params: {
    model: string
    prompt: string
    files: Array<{ mimeType: string; base64: string; kind: string }>
  }) => Promise<string | undefined>
}

const productCheckResponseSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  decisionConfidence: z.coerce.number().min(0).max(100).optional(),
  matchScore: z.coerce.number().min(0).max(100).nullable().optional(),
  // Legacy fallback if a test mock still passes `confidence`
  confidence: z.coerce.number().min(0).max(100).optional(),
  summary: z.string().trim().min(1).max(500),
  reasons: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  checks: z
    .array(
      z.object({
        name: z.enum([
          'product_image_analysis',
          'description_consistency',
          'category_verification',
          'marketplace_policy_compliance',
          'ownership_evidence_consistency',
        ]),
        status: z.enum(['PASSED', 'FAILED', 'WARNING', 'SKIPPED']),
        explanation: z.string().trim().min(1).max(400),
      }),
    )
    .min(1)
    .max(8),
})

function buildProductVerificationPrompt(input: RunProductAiVerificationInput): string {
  const photoCount = input.productPhotos.length
  const evidenceCount = input.evidenceFiles.length

  return [
    'You are the autonomous AI product moderation engine for SLX, an identity-verified peer-to-peer classifieds marketplace.',
    `You are given ${photoCount} product photo(s) followed by ${evidenceCount} private ownership evidence file(s).`,
    '',
    `Listing Title: ${input.title}`,
    `Listing Description: ${input.description}`,
    `Asking Price: PKR ${input.pricePkr}`,
    `Declared Condition: ${input.condition}`,
    `Selected Category: ${input.categoryName}`,
    `Available Marketplace Categories: ${input.availableCategories.join(', ')}`,
    `Optional Serial Number: ${input.serialNumber || 'Not provided'}`,
    `Ownership Notes: ${input.ownershipNotes || 'Not provided'}`,
    '',
    'Evaluate these 5 checks and return structured JSON:',
    '1. product_image_analysis: Do the product photos visibly show the described item with usable clarity? Mark FAILED if completely unrelated, blank, or unusable.',
    '2. description_consistency: Do the title and description match the visible photos without obvious contradictions, deceptive wording, or bait-and-switch claims? Do NOT claim photos prove authenticity or zero defects.',
    '3. category_verification: Does the item reasonably belong in the selected category (from the available categories list)? Mark FAILED if clearly mismatched (e.g., a car listed under Audio & Headphones).',
    '4. marketplace_policy_compliance: Check for SLX marketplace policy violations: prohibited/illegal items (weapons, drugs, stolen/counterfeit goods), scam or advance-payment lures, or abusive content. Mark FAILED on any clear policy violation.',
    '5. ownership_evidence_consistency: If ownership evidence files are attached, do they appear visually consistent with the product? A consistent document does NOT prove legal ownership. If no visual evidence is attached, mark SKIPPED (NEVER reject for missing optional evidence). Only mark FAILED if attached evidence clearly contradicts the listing.',
    '',
    'Score definitions (DO NOT confuse these two scores):',
    '- matchScore (0-100): How strongly the photos, category, description, and evidence match a legitimate compliant listing (95 = strong match, 1 = clear violation/mismatch).',
    '- decisionConfidence (0-100): How confident you are in your APPROVED or REJECTED decision (e.g., 95-100 when clearly rejecting a prohibited item or mismatched listing).',
    '',
    'Authoritative Decision rules (you MUST choose either APPROVED or REJECTED):',
    '- REJECTED: Required when there is a clear policy violation, strong evidence of deception, major photo-vs-description contradiction, clearly wrong category, or contradictory ownership evidence.',
    '- APPROVED: When the listing is compliant and passes the required checks. Missing optional ownership evidence (SKIPPED) must NEVER cause rejection.',
    '- Do NOT invent facts to force a decision.',
  ].join('\n')
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini product verification timed out')), timeoutMs)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}

async function callGeminiProductSdk(
  apiKey: string,
  params: {
    model: string
    prompt: string
    files: Array<{ mimeType: string; base64: string; kind: string }>
  },
): Promise<string | undefined> {
  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model: params.model,
    contents: [
      ...params.files.map((f) => ({
        inlineData: { mimeType: f.mimeType, data: f.base64 },
      })),
      { text: params.prompt },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          decision: { type: Type.STRING, enum: ['APPROVED', 'REJECTED'] },
          decisionConfidence: { type: Type.NUMBER },
          matchScore: { type: Type.NUMBER },
          summary: { type: Type.STRING },
          reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
          checks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: {
                  type: Type.STRING,
                  enum: [
                    'product_image_analysis',
                    'description_consistency',
                    'category_verification',
                    'marketplace_policy_compliance',
                    'ownership_evidence_consistency',
                  ],
                },
                status: { type: Type.STRING, enum: ['PASSED', 'FAILED', 'WARNING', 'SKIPPED'] },
                explanation: { type: Type.STRING },
              },
              required: ['name', 'status', 'explanation'],
            },
          },
        },
        required: [
          'decision',
          'decisionConfidence',
          'matchScore',
          'summary',
          'reasons',
          'checks',
        ],
      },
    },
  })
  return response.text
}

/**
 * Autonomous AI product listing verification using Gemini (`gemini-3.5-flash-lite`)
 * and the shared authoritative decision engine (APPROVED or REJECTED).
 * Technical failures return AI_ERROR without fabricating approval or rejection. Never throws.
 */
export async function runAutonomousProductVerification(
  input: RunProductAiVerificationInput,
  options: RunProductAiVerificationOptions = {},
): Promise<AiVerificationAuditRecord> {
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim()
  const apiKeyConfigured = apiKey.length > 0

  if (!options.generateText && !apiKeyConfigured) {
    return makeAiErrorAuditRecord({
      verificationType: 'PRODUCT',
      targetId: input.listingId,
      summary: 'AI product verification could not run because GEMINI_API_KEY is not configured.',
      reasons: ['Technical error: GEMINI_API_KEY is not configured; retry or admin review required.'],
    })
  }

  // Cap payload size: up to 3 product photos + up to 2 ownership evidence files
  const selectedFiles = [
    ...input.productPhotos.slice(0, 3),
    ...input.evidenceFiles.slice(0, 2),
  ].filter((f) => f.buffer.length > 0 && SUPPORTED_PRODUCT_MIMES.has(f.mimeType))

  if (selectedFiles.length === 0) {
    return makeAiErrorAuditRecord({
      verificationType: 'PRODUCT',
      targetId: input.listingId,
      summary: 'No supported product images were available for AI verification.',
      reasons: ['Technical error: no decodable product images were available for AI review.'],
    })
  }

  const prompt = buildProductVerificationPrompt(input)
  const encodedFiles = selectedFiles.map((f) => ({
    mimeType: f.mimeType,
    base64: f.buffer.toString('base64'),
    kind: f.kind,
  }))

  let rawText: string | undefined
  try {
    const callPromise = options.generateText
      ? options.generateText({
          model: AI_VERIFICATION_MODEL,
          prompt,
          files: encodedFiles,
        })
      : callGeminiProductSdk(apiKey, {
          model: AI_VERIFICATION_MODEL,
          prompt,
          files: encodedFiles,
        })
    rawText = await withTimeout(callPromise, options.timeoutMs ?? PRODUCT_AI_TIMEOUT_MS)
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[gemini-product-verification] Request failed:', {
        timestamp: new Date().toISOString(),
        model: AI_VERIFICATION_MODEL,
        apiKeyConfigured,
        listingId: input.listingId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      })
    }
    return makeAiErrorAuditRecord({
      verificationType: 'PRODUCT',
      targetId: input.listingId,
      summary: 'AI product verification failed due to a technical error; retry or admin review required.',
      reasons: ['Gemini API request failed or timed out during product review.'],
    })
  }

  let parsedJson: unknown
  try {
    parsedJson = rawText ? JSON.parse(rawText) : null
  } catch {
    parsedJson = null
  }

  const validated = productCheckResponseSchema.safeParse(parsedJson)
  if (!validated.success) {
    return makeAiErrorAuditRecord({
      verificationType: 'PRODUCT',
      targetId: input.listingId,
      summary: 'AI product verification returned a malformed response; retry or admin review required.',
      reasons: ['Structured product assessment failed validation; no decision fabricated.'],
    })
  }

  return evaluateAiVerificationDecision(validated.data, {
    verificationType: 'PRODUCT',
    targetId: input.listingId,
    requiredChecksForApproval: PRODUCT_REQUIRED_CHECKS,
    disqualifyingChecksForRejection: PRODUCT_DISQUALIFYING_CHECKS,
  })
}
