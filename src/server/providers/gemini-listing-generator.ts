import { GoogleGenAI, Type } from '@google/genai'
import { z } from 'zod'
import { LISTING_CONDITIONS, type ListingCondition } from '@/lib/validation/listings'
import { MAX_IMAGE_BYTES } from '@/lib/validation/verification'
import { AppError, RateLimitError } from '../services/errors'
import { GEMINI_FACE_COMPARISON_MODEL } from './gemini-face-comparison'

export const GEMINI_LISTING_MODEL = GEMINI_FACE_COMPARISON_MODEL
const GEMINI_LISTING_TIMEOUT_MS = 20_000
const SUPPORTED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export interface AiListingImageInput {
  buffer: Buffer
  mimeType: string
}

export interface AiCategoryOption {
  id: number
  name: string
}

export interface GenerateListingInput {
  images: AiListingImageInput[]
  categories: AiCategoryOption[]
}

export interface GeneratedListingDraft {
  title: string
  description: string
  suggestedCategoryId: number | null
  suggestedCondition: ListingCondition | null
  highlights: string[]
}

export interface GenerateListingOptions {
  apiKey?: string
  timeoutMs?: number
  /**
   * Optional test hook allowing automated tests to mock the Gemini SDK call
   * without making real network requests.
   */
  generateText?: (params: {
    model: string
    prompt: string
    images: Array<{ mimeType: string; base64: string }>
  }) => Promise<string | undefined>
}

const controlCharRegex = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

function sanitizePlainText(raw: string): string {
  return raw.replace(controlCharRegex, '').trim()
}

const rawGeminiListingSchema = z.object({
  title: z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length >= 3 && v.length <= 120, 'Generated title must be 3 to 120 characters'),
  description: z
    .string()
    .transform(sanitizePlainText)
    .refine(
      (v) => v.length >= 10 && v.length <= 4000,
      'Generated description must be 10 to 4000 characters',
    ),
  suggestedCategoryId: z.union([z.number(), z.string(), z.null()]).optional(),
  suggestedCondition: z.union([z.string(), z.null()]).optional(),
  highlights: z.array(z.string()).optional().default([]),
})

function buildListingPrompt(categories: AiCategoryOption[]): string {
  const categoryLines =
    categories.length > 0
      ? categories.map((c) => `- ${c.id}: ${c.name}`).join('\n')
      : '- (No categories available; return null for suggestedCategoryId)'

  return [
    'You are an experienced e-commerce marketplace listing writer helping a seller draft a clear, honest classifieds listing from their product photos.',
    '',
    'Analyze ONLY what is visibly shown in the uploaded product image(s) and return structured JSON:',
    '- title: Clear, concise product title (5-100 characters, plain text only, no emojis or ALL CAPS hype).',
    '- description: Natural, informative plain-text marketplace description (2-4 sentences) describing visible design, physical condition, and visible included items. Do NOT use HTML or Markdown.',
    '- suggestedCategoryId: Pick the best matching numeric category ID from the available list below, or null if none clearly fits.',
    `- suggestedCondition: Pick ONE of ${LISTING_CONDITIONS.join(', ')} based strictly on visible wear, or null if unclear.`,
    '- highlights: 3 to 5 short, factual bullet-style highlights (plain text, max 100 chars each) of clearly visible features.',
    '',
    'Strict truthfulness rules:',
    '- NEVER invent specifications, storage sizes, RAM, battery health, brand names, model numbers, warranties, or accessories that are not clearly visible in the image(s).',
    '- If a detail cannot be confirmed from the photos, omit it instead of guessing.',
    '- Write in clean, natural English suitable for a trusted local marketplace.',
    '',
    'Available marketplace categories (ID: Name):',
    categoryLines,
  ].join('\n')
}

function isQuotaError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const errRecord = error as Error & { status?: number | string; code?: number | string }
  if (errRecord.status === 429 || errRecord.code === 429) return true
  const msg = (error.message || '').toLowerCase()
  return msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota')
}

function logListingAiError(params: {
  reason: string
  apiKeyConfigured: boolean
  error?: unknown
  details?: string
}): void {
  if (process.env.NODE_ENV === 'test') return

  const errObj = params.error instanceof Error ? params.error : null
  const errRecord = errObj as (Error & { status?: number | string; code?: number | string }) | null

  const payload = {
    timestamp: new Date().toISOString(),
    model: GEMINI_LISTING_MODEL,
    apiKeyConfigured: params.apiKeyConfigured,
    reason: params.reason,
    errorName: errObj?.name ?? null,
    statusCode: errRecord?.status ?? errRecord?.code ?? null,
    errorMessage: errObj ? errObj.message.slice(0, 300) : (params.details ?? null),
  }
  console.error('[gemini-listing-generator]', JSON.stringify(payload))
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini request timed out')), timeoutMs)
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

async function callGeminiSdk(
  apiKey: string,
  params: {
    model: string
    prompt: string
    images: Array<{ mimeType: string; base64: string }>
  },
): Promise<string | undefined> {
  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model: params.model,
    contents: [
      ...params.images.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64,
        },
      })),
      { text: params.prompt },
    ],
    config: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: {
            type: Type.STRING,
            description: 'Concise plain-text product title.',
          },
          description: {
            type: Type.STRING,
            description: 'Informative plain-text marketplace description.',
          },
          suggestedCategoryId: {
            type: Type.INTEGER,
            nullable: true,
            description: 'Matching category ID from the provided list, or null.',
          },
          suggestedCondition: {
            type: Type.STRING,
            nullable: true,
            enum: [...LISTING_CONDITIONS],
            description: 'Matching condition enum value, or null.',
          },
          highlights: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 5 short factual visible highlights.',
          },
        },
        required: ['title', 'description', 'highlights'],
      },
    },
  })

  return response.text
}

/**
 * Generates an editable listing draft from 1–3 seller product images using Gemini.
 * Never persists data and never exposes API keys or internal errors.
 */
export async function generateListingWithGemini(
  input: GenerateListingInput,
  options: GenerateListingOptions = {},
): Promise<GeneratedListingDraft> {
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim()
  const apiKeyConfigured = apiKey.length > 0

  if (!options.generateText && !apiKeyConfigured) {
    logListingAiError({
      reason: 'missing_api_key',
      apiKeyConfigured: false,
      details: 'GEMINI_API_KEY is missing or empty.',
    })
    throw new AppError({
      code: 'INTERNAL_ERROR',
      statusCode: 503,
      publicMessage: 'AI listing generation is currently unavailable.',
    })
  }

  if (input.images.length < 1 || input.images.length > 3) {
    throw new AppError({
      code: 'VALIDATION_ERROR',
      statusCode: 400,
      publicMessage: 'Select between 1 and 3 product photos for AI generation.',
    })
  }

  for (const img of input.images) {
    if (
      img.buffer.length === 0 ||
      img.buffer.length > MAX_IMAGE_BYTES ||
      !SUPPORTED_IMAGE_MIMES.has(img.mimeType)
    ) {
      throw new AppError({
        code: 'VALIDATION_ERROR',
        statusCode: 400,
        publicMessage: 'One or more selected photos are invalid or exceed the size limit.',
      })
    }
  }

  const prompt = buildListingPrompt(input.categories)
  const encodedImages = input.images.map((img) => ({
    mimeType: img.mimeType,
    base64: img.buffer.toString('base64'),
  }))

  let rawText: string | undefined
  try {
    const callPromise = options.generateText
      ? options.generateText({ model: GEMINI_LISTING_MODEL, prompt, images: encodedImages })
      : callGeminiSdk(apiKey, { model: GEMINI_LISTING_MODEL, prompt, images: encodedImages })
    rawText = await withTimeout(callPromise, options.timeoutMs ?? GEMINI_LISTING_TIMEOUT_MS)
  } catch (error) {
    logListingAiError({
      reason: isQuotaError(error) ? 'quota_exceeded' : 'api_request_failed',
      apiKeyConfigured,
      error,
    })
    if (isQuotaError(error)) {
      throw new RateLimitError(60)
    }
    throw new AppError({
      code: 'INTERNAL_ERROR',
      statusCode: 503,
      publicMessage: 'AI listing generation could not be completed right now. Please try again.',
    })
  }

  if (!rawText || typeof rawText !== 'string') {
    logListingAiError({
      reason: 'empty_response',
      apiKeyConfigured,
      details: 'Gemini returned an empty response.',
    })
    throw new AppError({
      code: 'INTERNAL_ERROR',
      statusCode: 502,
      publicMessage: 'AI returned an empty response. Please try again.',
    })
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch (error) {
    logListingAiError({
      reason: 'malformed_json',
      apiKeyConfigured,
      error,
    })
    throw new AppError({
      code: 'INTERNAL_ERROR',
      statusCode: 502,
      publicMessage: 'AI returned an unreadable response. Please try again.',
    })
  }

  const validated = rawGeminiListingSchema.safeParse(parsedJson)
  if (!validated.success) {
    logListingAiError({
      reason: 'invalid_schema',
      apiKeyConfigured,
      details: validated.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    })
    throw new AppError({
      code: 'INTERNAL_ERROR',
      statusCode: 502,
      publicMessage: 'AI returned an incomplete listing draft. Please try again.',
    })
  }

  // Strictly map suggested category & condition against existing valid values; fall back to null.
  const validCategoryIds = new Set(input.categories.map((c) => c.id))
  const rawCat = validated.data.suggestedCategoryId
  const numericCat =
    typeof rawCat === 'number'
      ? rawCat
      : typeof rawCat === 'string' && /^\d+$/.test(rawCat.trim())
        ? Number(rawCat.trim())
        : null
  const suggestedCategoryId =
    numericCat !== null && validCategoryIds.has(numericCat) ? numericCat : null

  const validConditions = new Set<string>(LISTING_CONDITIONS)
  const rawCond =
    typeof validated.data.suggestedCondition === 'string'
      ? validated.data.suggestedCondition.trim().toUpperCase()
      : null
  const suggestedCondition =
    rawCond && validConditions.has(rawCond) ? (rawCond as ListingCondition) : null

  const highlights = validated.data.highlights
    .map((h) => sanitizePlainText(h).slice(0, 140))
    .filter((h) => h.length >= 2)
    .slice(0, 5)

  return {
    title: validated.data.title,
    description: validated.data.description,
    suggestedCategoryId,
    suggestedCondition,
    highlights,
  }
}
