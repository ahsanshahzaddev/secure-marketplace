import { GoogleGenAI, Type } from '@google/genai'
import { z } from 'zod'
import {
  AI_VERIFICATION_MODEL,
  evaluateAiVerificationDecision,
  makeAiErrorAuditRecord,
  makeNeedsReviewAuditRecord,
  type AiVerificationAuditRecord,
  type AiVerificationCheck,
} from './ai-verification-engine'
import {
  compareFacesWithGemini,
  type CompareFacesInput,
  type FaceComparisonResult,
} from './gemini-face-comparison'

const PROFILE_AI_TIMEOUT_MS = 22_000
const SUPPORTED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const PROFILE_REQUIRED_CHECKS = new Set([
  'document_image_quality',
  'information_extraction_consistency',
  'front_back_document_consistency',
  'face_comparison',
])

const PROFILE_DISQUALIFYING_CHECKS = new Set([
  'document_image_quality',
  'information_extraction_consistency',
  'front_back_document_consistency',
  'face_comparison',
])

export interface RunProfileAiVerificationInput {
  cnicNumber: string
  dateOfBirth: string
  fullName: string
  cnicFrontBuffer: Buffer
  cnicFrontMimeType: string
  cnicBackBuffer: Buffer
  cnicBackMimeType: string
  selfieBuffer: Buffer
  selfieMimeType: string
  consentGranted: boolean
}

export interface RunProfileAiVerificationOutput {
  faceComparison: FaceComparisonResult
  audit: AiVerificationAuditRecord
}

export interface RunProfileAiVerificationOptions {
  apiKey?: string
  timeoutMs?: number
  /**
   * Optional test hooks so automated tests never make real Gemini API calls.
   */
  compareFaces?: (input: CompareFacesInput) => Promise<FaceComparisonResult>
  generateDocumentCheckText?: (params: {
    model: string
    prompt: string
    cnicFrontBase64: string
    cnicFrontMimeType: string
    cnicBackBase64: string
    cnicBackMimeType: string
  }) => Promise<string | undefined>
}

const documentCheckResponseSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  decisionConfidence: z.coerce.number().min(0).max(100).optional(),
  identityMatchScore: z.coerce.number().min(0).max(100).nullable().optional(),
  // Legacy fallback if a test mock still passes `confidence`
  confidence: z.coerce.number().min(0).max(100).optional(),
  summary: z.string().trim().min(1).max(500),
  reasons: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  checks: z
    .array(
      z.object({
        name: z.enum([
          'document_image_quality',
          'information_extraction_consistency',
          'front_back_document_consistency',
        ]),
        status: z.enum(['PASSED', 'FAILED', 'WARNING', 'SKIPPED']),
        explanation: z.string().trim().min(1).max(400),
      }),
    )
    .min(1)
    .max(6),
})

function buildProfileDocumentPrompt(input: {
  cnicNumber: string
  dateOfBirth: string
  fullName: string
}): string {
  return [
    'You are the autonomous AI identity verification engine for SLX, a university prototype marketplace in Pakistan.',
    'Analyze Image 1 (CNIC Front) and Image 2 (CNIC Back) and compare them against the submitted applicant fields.',
    '',
    `Submitted Full Name: ${input.fullName}`,
    `Submitted CNIC Number: ${input.cnicNumber}`,
    `Submitted Date of Birth: ${input.dateOfBirth}`,
    '',
    'Perform these 3 checks and return structured JSON:',
    '1. document_image_quality: Are both images sufficiently clear, visible, and readable to verify a Pakistani CNIC? Mark FAILED if unreadable, severely blurry, or blank/placeholder.',
    '2. information_extraction_consistency: FIRST verify that the submitted document is actually a Pakistani CNIC (Computerized National Identity Card). If it is a foreign ID (e.g., US/California ID, driver license, passport, student card, or unrelated image), mark FAILED and include "Submitted document is not a Pakistani CNIC." in reasons. SECOND verify that visible Name, CNIC Number, and Date of Birth are consistent with the submitted applicant fields. If they clearly contradict the submitted info, mark FAILED.',
    '3. front_back_document_consistency: Do the front and back images appear to belong to the same Pakistani CNIC without obvious tampering or mismatched document types? Mark FAILED if mismatched or tampered.',
    '',
    'Score definitions (DO NOT confuse these two scores):',
    '- identityMatchScore (0-100): How strongly the document and visible details match a valid Pakistani CNIC for this applicant (95 = strong match, 1 = completely wrong document or mismatched identity).',
    '- decisionConfidence (0-100): How confident you are in your APPROVED or REJECTED decision (e.g., 95-100 when clearly rejecting a non-Pakistani ID or mismatched details).',
    '',
    'Authoritative Decision rules (you MUST choose either APPROVED or REJECTED):',
    '- REJECTED: Required whenever the document is NOT a Pakistani CNIC, when visible identity details contradict the applicant fields, when front/back are inconsistent/tampered, or when the images are too unreadable to verify.',
    '- APPROVED: Only when the document is a readable Pakistani CNIC and all 3 checks are consistent with the submitted applicant information.',
    '- Do NOT invent facts. Do NOT claim government/NADRA validation or cryptographic authenticity.',
  ].join('\n')
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Gemini profile check timed out')), timeoutMs)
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

async function callGeminiDocumentCheck(
  apiKey: string,
  params: {
    model: string
    prompt: string
    cnicFrontBase64: string
    cnicFrontMimeType: string
    cnicBackBase64: string
    cnicBackMimeType: string
  },
): Promise<string | undefined> {
  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model: params.model,
    contents: [
      { inlineData: { mimeType: params.cnicFrontMimeType, data: params.cnicFrontBase64 } },
      { inlineData: { mimeType: params.cnicBackMimeType, data: params.cnicBackBase64 } },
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
          identityMatchScore: { type: Type.NUMBER },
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
                    'document_image_quality',
                    'information_extraction_consistency',
                    'front_back_document_consistency',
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
          'identityMatchScore',
          'summary',
          'reasons',
          'checks',
        ],
      },
    },
  })
  return response.text
}

function faceComparisonToCheck(face: FaceComparisonResult): AiVerificationCheck {
  if (
    face.status === 'POSSIBLE_MATCH' &&
    (face.confidence === 'HIGH' || face.confidence === 'MEDIUM')
  ) {
    return {
      name: 'face_comparison',
      status: 'PASSED',
      explanation: face.explanation,
    }
  }
  if (face.status === 'POSSIBLE_MISMATCH' && face.confidence === 'HIGH') {
    return {
      name: 'face_comparison',
      status: 'FAILED',
      explanation: face.explanation,
    }
  }
  return {
    name: 'face_comparison',
    status: 'WARNING',
    explanation: face.explanation,
  }
}

/**
 * Autonomous AI profile verification orchestrator:
 * 1. Reuses existing compareFacesWithGemini (CNIC front vs selfie).
 * 2. Runs CNIC front+back document-type, quality, extraction consistency, and front/back consistency via Gemini.
 * 3. Combines all checks through the shared authoritative decision engine (APPROVED or REJECTED).
 * Technical failures return AI_ERROR without fabricating approval or rejection.
 * Never throws and never exposes API keys, image bytes, or PII in logs.
 */
export async function runAutonomousProfileVerification(
  input: RunProfileAiVerificationInput,
  options: RunProfileAiVerificationOptions = {},
): Promise<RunProfileAiVerificationOutput> {
  if (!input.consentGranted) {
    const faceComparison: FaceComparisonResult = {
      status: 'UNAVAILABLE',
      confidence: 'UNKNOWN',
      explanation: 'AI comparison was not run because user consent was not provided.',
      provider: 'gemini-experimental',
      model: AI_VERIFICATION_MODEL,
      checkedAt: new Date().toISOString(),
      autoRejected: false,
    }
    return {
      faceComparison,
      audit: makeNeedsReviewAuditRecord({
        verificationType: 'PROFILE',
        summary: 'AI verification was skipped because the user did not grant AI consent.',
        reasons: ['User did not consent to automated AI verification; routed for manual review.'],
        checks: [
          {
            name: 'user_ai_consent',
            status: 'SKIPPED',
            explanation: 'User opted out of automated AI verification.',
          },
        ],
      }),
    }
  }

  // Step 1: Reuse existing Gemini face comparison
  const runFaceCompare = options.compareFaces ?? compareFacesWithGemini
  let faceComparison: FaceComparisonResult
  try {
    faceComparison = await runFaceCompare({
      cnicFrontBuffer: input.cnicFrontBuffer,
      cnicFrontMimeType: input.cnicFrontMimeType,
      selfieBuffer: input.selfieBuffer,
      selfieMimeType: input.selfieMimeType,
    })
  } catch {
    faceComparison = {
      status: 'UNAVAILABLE',
      confidence: 'UNKNOWN',
      explanation: 'AI comparison could not be completed.',
      provider: 'gemini-experimental',
      model: AI_VERIFICATION_MODEL,
      checkedAt: new Date().toISOString(),
      autoRejected: false,
    }
  }

  const faceCheck = faceComparisonToCheck(faceComparison)

  // Step 2: Run CNIC front + back document checks via Gemini
  const apiKey = (options.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim()
  const apiKeyConfigured = apiKey.length > 0

  if (
    (!options.generateDocumentCheckText && !apiKeyConfigured) ||
    !SUPPORTED_IMAGE_MIMES.has(input.cnicFrontMimeType) ||
    !SUPPORTED_IMAGE_MIMES.has(input.cnicBackMimeType)
  ) {
    // If face comparison alone clearly detected a high-confidence mismatch, still honor rejection rule.
    if (faceComparison.status === 'POSSIBLE_MISMATCH' && faceComparison.confidence === 'HIGH') {
      const audit = evaluateAiVerificationDecision(
        {
          decision: 'REJECTED',
          decisionConfidence: 95,
          identityMatchScore: 10,
          summary: 'High-confidence facial mismatch detected between CNIC portrait and selfie.',
          reasons: [faceComparison.explanation],
          checks: [faceCheck],
        },
        {
          verificationType: 'PROFILE',
          requiredChecksForApproval: PROFILE_REQUIRED_CHECKS,
          disqualifyingChecksForRejection: PROFILE_DISQUALIFYING_CHECKS,
        },
      )
      return {
        faceComparison: { ...faceComparison, autoRejected: audit.decision === 'REJECTED' },
        audit,
      }
    }

    return {
      faceComparison: { ...faceComparison, autoRejected: false },
      audit: makeAiErrorAuditRecord({
        verificationType: 'PROFILE',
        summary: 'AI document verification could not run because GEMINI_API_KEY is missing or image format is unsupported.',
        reasons: ['Technical error: GEMINI_API_KEY is not configured or image format is unsupported.'],
        checks: [
          {
            name: 'document_image_quality',
            status: 'WARNING',
            explanation: 'Document AI check could not be run.',
          },
          faceCheck,
        ],
      }),
    }
  }

  let rawDocText: string | undefined
  try {
    const prompt = buildProfileDocumentPrompt({
      cnicNumber: input.cnicNumber,
      dateOfBirth: input.dateOfBirth,
      fullName: input.fullName,
    })
    const reqParams = {
      model: AI_VERIFICATION_MODEL,
      prompt,
      cnicFrontBase64: input.cnicFrontBuffer.toString('base64'),
      cnicFrontMimeType: input.cnicFrontMimeType,
      cnicBackBase64: input.cnicBackBuffer.toString('base64'),
      cnicBackMimeType: input.cnicBackMimeType,
    }
    const callPromise = options.generateDocumentCheckText
      ? options.generateDocumentCheckText(reqParams)
      : callGeminiDocumentCheck(apiKey, reqParams)
    rawDocText = await withTimeout(callPromise, options.timeoutMs ?? PROFILE_AI_TIMEOUT_MS)
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[gemini-profile-verification] Document check failed:', {
        timestamp: new Date().toISOString(),
        model: AI_VERIFICATION_MODEL,
        apiKeyConfigured,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      })
    }
    // Preserve high-confidence face mismatch auto-rejection even if document check fails;
    // otherwise return explicit AI_ERROR without fabricating approval or rejection.
    if (faceComparison.status === 'POSSIBLE_MISMATCH' && faceComparison.confidence === 'HIGH') {
      const audit = evaluateAiVerificationDecision(
        {
          decision: 'REJECTED',
          decisionConfidence: 95,
          identityMatchScore: 10,
          summary: 'High-confidence facial mismatch detected between CNIC portrait and selfie.',
          reasons: [faceComparison.explanation],
          checks: [faceCheck],
        },
        {
          verificationType: 'PROFILE',
          requiredChecksForApproval: PROFILE_REQUIRED_CHECKS,
          disqualifyingChecksForRejection: PROFILE_DISQUALIFYING_CHECKS,
        },
      )
      return {
        faceComparison: { ...faceComparison, autoRejected: audit.decision === 'REJECTED' },
        audit,
      }
    }

    return {
      faceComparison: { ...faceComparison, autoRejected: false },
      audit: makeAiErrorAuditRecord({
        verificationType: 'PROFILE',
        summary: 'AI document verification failed due to a technical error; retry or admin review required.',
        reasons: ['Gemini API request failed or timed out during document review.'],
        checks: [
          {
            name: 'document_image_quality',
            status: 'WARNING',
            explanation: 'Document AI analysis failed or timed out.',
          },
          faceCheck,
        ],
      }),
    }
  }

  let parsedDocJson: unknown
  try {
    parsedDocJson = rawDocText ? JSON.parse(rawDocText) : null
  } catch {
    parsedDocJson = null
  }

  const docValidated = documentCheckResponseSchema.safeParse(parsedDocJson)
  if (!docValidated.success) {
    return {
      faceComparison: { ...faceComparison, autoRejected: false },
      audit: makeAiErrorAuditRecord({
        verificationType: 'PROFILE',
        summary: 'AI document verification returned a malformed response; retry or admin review required.',
        reasons: ['Structured document assessment could not be validated; no decision fabricated.'],
        checks: [faceCheck],
      }),
    }
  }

  const docData = docValidated.data
  const combinedChecks: AiVerificationCheck[] = [...docData.checks, faceCheck]

  // Check if any document check failed — a passing face comparison MUST NEVER override failed document checks.
  const anyDocCheckFailed = docData.checks.some((c) => c.status === 'FAILED')
  const docRejected = docData.decision === 'REJECTED' || anyDocCheckFailed

  // Technical failure in face comparison cannot fabricate an APPROVED verdict,
  // but if document verification already found a disqualifying mismatch, still REJECT.
  if (faceComparison.status === 'UNAVAILABLE' && !docRejected) {
    return {
      faceComparison: { ...faceComparison, autoRejected: false },
      audit: makeAiErrorAuditRecord({
        verificationType: 'PROFILE',
        summary: 'Face comparison service was unavailable; cannot complete automated approval.',
        reasons: ['Face comparison encountered a technical error; retry or admin review required.'],
        checks: combinedChecks,
      }),
    }
  }

  let combinedDecision: 'APPROVED' | 'REJECTED' = docRejected ? 'REJECTED' : 'APPROVED'
  let combinedDecisionConfidence = docData.decisionConfidence ?? docData.confidence ?? 90
  const combinedIdentityMatchScore = docData.identityMatchScore ?? null
  const combinedReasons = [...docData.reasons]

  if (faceCheck.status === 'FAILED') {
    combinedDecision = 'REJECTED'
    combinedDecisionConfidence = Math.max(combinedDecisionConfidence, 95)
    combinedReasons.unshift(faceComparison.explanation)
  } else if (faceCheck.status === 'WARNING' && !docRejected) {
    // Low-confidence / inconclusive face comparison when document passed:
    // under autonomous prototype policy, reject with a clear reason asking for a clearer selfie
    // instead of stalling in a routine manual queue.
    combinedDecision = 'REJECTED'
    combinedReasons.push(
      `Face comparison could not confirm a match: ${faceComparison.explanation}`,
    )
  }

  const audit = evaluateAiVerificationDecision(
    {
      decision: combinedDecision,
      decisionConfidence: combinedDecisionConfidence,
      identityMatchScore: combinedIdentityMatchScore,
      summary: docData.summary,
      reasons: combinedReasons,
      checks: combinedChecks,
    },
    {
      verificationType: 'PROFILE',
      requiredChecksForApproval: PROFILE_REQUIRED_CHECKS,
      disqualifyingChecksForRejection: PROFILE_DISQUALIFYING_CHECKS,
    },
  )

  return {
    faceComparison: {
      ...faceComparison,
      autoRejected: audit.decision === 'REJECTED' && faceCheck.status === 'FAILED',
    },
    audit,
  }
}
