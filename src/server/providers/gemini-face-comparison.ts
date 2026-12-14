import { GoogleGenAI, Type } from '@google/genai'
import { z } from 'zod'

export const GEMINI_FACE_COMPARISON_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_TIMEOUT_MS = 15_000

export const AI_AUTO_REJECTION_REASON =
  'Automatically rejected by AI face verification: Gemini detected a high-confidence mismatch between the submitted CNIC portrait and selfie.'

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
  autoRejected?: boolean
}

/**
 * Only a HIGH-confidence POSSIBLE_MISMATCH with explicit user consent triggers
 * automatic rejection. POSSIBLE_MATCH never auto-approves.
 */
export function shouldAutoRejectFaceComparison(
  result: Partial<FaceComparisonResult> | null | undefined,
  consentGranted: boolean,
): boolean {
  if (!consentGranted || !result) return false
  return result.status === 'POSSIBLE_MISMATCH' && result.confidence === 'HIGH'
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

function extractSafeApiErrorDetails(error: unknown): {
  errorName: string
  errorMessage: string
  statusCode: number | string | null
  apiDetails: string | null
} {
  if (!(error instanceof Error)) {
    return {
      errorName: 'UnknownError',
      errorMessage: String(error).slice(0, 300),
      statusCode: null,
      apiDetails: null,
    }
  }

  const errRecord = error as Error & {
    status?: number | string
    code?: number | string
    errorDetails?: unknown
  }

  let statusCode: number | string | null = errRecord.status ?? errRecord.code ?? null
  let apiDetails: string | null = null
  const rawMessage = error.message || 'Unknown Gemini API error'

  // @google/genai ApiError often embeds a JSON payload in error.message.
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: { code?: number | string; status?: string; message?: string }
    }
    if (parsed?.error) {
      statusCode = statusCode ?? parsed.error.code ?? null
      const statusText = parsed.error.status ? `${parsed.error.status}: ` : ''
      apiDetails = `${statusText}${parsed.error.message ?? ''}`.trim().slice(0, 400) || null
    }
  } catch {
    if (errRecord.errorDetails !== undefined) {
      apiDetails = String(errRecord.errorDetails).slice(0, 400)
    }
  }

  return {
    errorName: error.name || 'Error',
    errorMessage: rawMessage.slice(0, 400),
    statusCode,
    apiDetails,
  }
}

/**
 * Logs safe server-side diagnostics for Gemini failures in development and production.
 * Never logs API keys, image bytes, base64 payloads, or personal applicant information.
 */
function logGeminiDiagnostic(params: {
  reason: string
  apiKeyConfigured: boolean
  model: string
  error?: unknown
  details?: string
}): void {
  if (process.env.NODE_ENV === 'test') {
    return
  }

  const extracted = params.error ? extractSafeApiErrorDetails(params.error) : null
  const payload = {
    timestamp: new Date().toISOString(),
    model: params.model,
    apiKeyConfigured: params.apiKeyConfigured,
    reason: params.reason,
    errorName: extracted?.errorName ?? null,
    errorMessage: extracted?.errorMessage ?? params.details ?? null,
    statusCode: extracted?.statusCode ?? null,
    apiDetails: extracted?.apiDetails ?? null,
  }

  if (process.env.NODE_ENV === 'development') {
    console.error('[gemini-face-comparison] Request failed:', payload)
  } else {
    console.error('[gemini-face-comparison] Error:', JSON.stringify(payload))
  }
}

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
  const apiKeyConfigured = apiKey.length > 0
  if (!options.generateText && !apiKeyConfigured) {
    logGeminiDiagnostic({
      reason: 'missing_api_key',
      apiKeyConfigured: false,
      model: GEMINI_FACE_COMPARISON_MODEL,
      details: 'GEMINI_API_KEY is missing or empty in server environment.',
    })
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
  } catch (error) {
    logGeminiDiagnostic({
      reason: 'api_request_failed',
      apiKeyConfigured,
      model: GEMINI_FACE_COMPARISON_MODEL,
      error,
    })
    return makeUnavailableFaceComparisonResult('AI comparison could not be completed.')
  }

  if (!rawText || typeof rawText !== 'string') {
    logGeminiDiagnostic({
      reason: 'empty_response',
      apiKeyConfigured,
      model: GEMINI_FACE_COMPARISON_MODEL,
      details: 'Gemini returned an empty response body.',
    })
    return makeUnavailableFaceComparisonResult('AI comparison returned an empty response.')
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch (error) {
    logGeminiDiagnostic({
      reason: 'malformed_json',
      apiKeyConfigured,
      model: GEMINI_FACE_COMPARISON_MODEL,
      error,
    })
    return makeUnavailableFaceComparisonResult('AI comparison returned a malformed response.')
  }

  const validated = geminiStructuredResponseSchema.safeParse(parsedJson)
  if (!validated.success) {
    logGeminiDiagnostic({
      reason: 'invalid_schema',
      apiKeyConfigured,
      model: GEMINI_FACE_COMPARISON_MODEL,
      details: validated.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    })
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
