import { GoogleGenAI, Type } from '@google/genai'
import { z } from 'zod'

export const GEMINI_FACE_COMPARISON_MODEL = 'gemini-2.5-flash'
const GEMINI_TIMEOUT_MS = 15_000

export type FaceComparisonStatus =
  | 'POSSIBLE_MATCH'
  | 'POSSIBLE_MISMATCH'
  | 'INCONCLUSIVE'
  | 'UNAVAILABLE'

export type FaceComparisonConfidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNKNOWN'

export interface FaceComparisonResult {
  status: FaceComparisonStatus
  confidence: FaceComparisonConfidence
  explanation: string
  provider: 'gemini-experimental'
  model: string
  checkedAt: string
}

export interface CompareFacesInput {
  cnicFrontBuffer: Buffer
  cnicFrontMimeType: string
  selfieBuffer: Buffer
  selfieMimeType: string
}

export interface CompareFacesOptions {
  apiKey?: string
  timeoutMs?: number
  /**
   * Optional test hook allowing automated tests to mock the Gemini SDK call
   * without making real network requests.
   */
  generateText?: (params: {
    model: string
    cnicFrontBase64: string
    cnicFrontMimeType: string
    selfieBase64: string
    selfieMimeType: string
  }) => Promise<string | undefined>
}

const SUPPORTED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const geminiStructuredResponseSchema = z.object({
  status: z.enum(['POSSIBLE_MATCH', 'POSSIBLE_MISMATCH', 'INCONCLUSIVE']),
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']),
  explanation: z.string().trim().min(1).max(400),
})

const FACE_COMPARISON_PROMPT = [
  'You are assisting a human reviewer by visually comparing two images:',
  'Image 1 is the front of an ID card (CNIC) containing a small portrait photo.',
  'Image 2 is a separate selfie photograph of a person.',
  '',
  'Task: Assess ONLY whether the visible facial appearance in Image 1 and Image 2 seems consistent.',
  'Rules:',
  '- Do NOT identify the individual by name or infer sensitive personal attributes.',
  '- Do NOT output or invent any numerical similarity percentage.',
  '- If either image does not show a clearly visible human face, is blurry, occluded, or is a placeholder/specimen graphic without a face, return status "INCONCLUSIVE".',
  '- Keep the explanation short (1-2 neutral sentences) describing only visual consistency or image quality observations.',
].join('\n')

export function makeUnavailableFaceComparisonResult(
  explanation = 'AI comparison could not be completed.',
): FaceComparisonResult {
  return {
    status: 'UNAVAILABLE',
    confidence: 'UNKNOWN',
    explanation,
    provider: 'gemini-experimental',
    model: GEMINI_FACE_COMPARISON_MODEL,
    checkedAt: new Date().toISOString(),
  }
}

async function callGeminiSdk(
  apiKey: string,
  params: {
    model: string
    cnicFrontBase64: string
    cnicFrontMimeType: string
    selfieBase64: string
    selfieMimeType: string
  },
): Promise<string | undefined> {
  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model: params.model,
    contents: [
      {
        inlineData: {
          mimeType: params.cnicFrontMimeType,
          data: params.cnicFrontBase64,
        },
      },
      {
        inlineData: {
          mimeType: params.selfieMimeType,
          data: params.selfieBase64,
        },
      },
      {
        text: FACE_COMPARISON_PROMPT,
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          status: {
            type: Type.STRING,
            enum: ['POSSIBLE_MATCH', 'POSSIBLE_MISMATCH', 'INCONCLUSIVE'],
            description: 'High-level visual consistency assessment.',
          },
          confidence: {
            type: Type.STRING,
            enum: ['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'],
            description: 'Qualitative confidence level for the visual assessment.',
          },
          explanation: {
            type: Type.STRING,
            description: 'Short 1-2 sentence explanation of the visual assessment.',
          },
        },
        required: ['status', 'confidence', 'explanation'],
      },
    },
  })

  return response.text
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Gemini request timed out'))
    }, timeoutMs)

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

/**
 * Experimental AI-assisted visual comparison between a CNIC front photo and a selfie
 * using Google Gemini (`@google/genai`). Never throws — gracefully returns UNAVAILABLE
 * when unconfigured, timed out, errored, or malformed.
 */
export async function compareFacesWithGemini(
  input: CompareFacesInput,
  options: CompareFacesOptions = {},
): Promise<FaceComparisonResult> {
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim()
  if (!options.generateText && !apiKey) {
    return makeUnavailableFaceComparisonResult(
      'AI comparison is unavailable because GEMINI_API_KEY is not configured.',
    )
  }

  if (
    input.cnicFrontBuffer.length === 0 ||
    input.selfieBuffer.length === 0 ||
    !SUPPORTED_IMAGE_MIMES.has(input.cnicFrontMimeType) ||
    !SUPPORTED_IMAGE_MIMES.has(input.selfieMimeType)
  ) {
    return {
      status: 'INCONCLUSIVE',
      confidence: 'UNKNOWN',
      explanation: 'One or both images were missing or in an unsupported format for AI comparison.',
      provider: 'gemini-experimental',
      model: GEMINI_FACE_COMPARISON_MODEL,
      checkedAt: new Date().toISOString(),
    }
  }

  const requestParams = {
    model: GEMINI_FACE_COMPARISON_MODEL,
    cnicFrontBase64: input.cnicFrontBuffer.toString('base64'),
    cnicFrontMimeType: input.cnicFrontMimeType,
    selfieBase64: input.selfieBuffer.toString('base64'),
    selfieMimeType: input.selfieMimeType,
  }

  let rawText: string | undefined
  try {
    const callPromise = options.generateText
      ? options.generateText(requestParams)
      : callGeminiSdk(apiKey, requestParams)
    rawText = await withTimeout(callPromise, options.timeoutMs ?? GEMINI_TIMEOUT_MS)
  } catch {
    // Do not log image buffers, CNIC details, or API credentials.
    return makeUnavailableFaceComparisonResult('AI comparison could not be completed.')
  }

  if (!rawText || typeof rawText !== 'string') {
    return makeUnavailableFaceComparisonResult('AI comparison returned an empty response.')
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch {
    return makeUnavailableFaceComparisonResult('AI comparison returned a malformed response.')
  }

  const validated = geminiStructuredResponseSchema.safeParse(parsedJson)
  if (!validated.success) {
    return makeUnavailableFaceComparisonResult('AI comparison returned an unexpected response.')
  }

  return {
    status: validated.data.status,
    confidence: validated.data.confidence,
    explanation: validated.data.explanation,
    provider: 'gemini-experimental',
    model: GEMINI_FACE_COMPARISON_MODEL,
    checkedAt: new Date().toISOString(),
  }
}
