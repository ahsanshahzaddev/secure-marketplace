import { z } from 'zod'
import { GEMINI_FACE_COMPARISON_MODEL } from './gemini-face-comparison'

export const AI_VERIFICATION_MODEL = GEMINI_FACE_COMPARISON_MODEL

/**
 * Authoritative decisions returned by a successful AI verification run.
 */
export const AI_AUTHORITATIVE_DECISIONS = ['APPROVED', 'REJECTED'] as const
export type AiAuthoritativeDecision = (typeof AI_AUTHORITATIVE_DECISIONS)[number]

/**
 * All persisted audit decision states:
 * - APPROVED / REJECTED: Normal authoritative AI outcomes, automatically executed.
 * - AI_ERROR: Technical failure (API unavailable, timeout, malformed JSON) — never fabricates approval/rejection.
 * - NEEDS_REVIEW: Retained for backwards compatibility with legacy records or explicit AI consent opt-out.
 */
export const AI_VERIFICATION_DECISIONS = [
  'APPROVED',
  'REJECTED',
  'AI_ERROR',
  'NEEDS_REVIEW',
] as const
export type AiVerificationDecision = (typeof AI_VERIFICATION_DECISIONS)[number]

export const AI_CHECK_STATUSES = ['PASSED', 'FAILED', 'WARNING', 'SKIPPED'] as const
export type AiCheckStatus = (typeof AI_CHECK_STATUSES)[number]

export type AiVerificationType = 'PROFILE' | 'PRODUCT'

const controlCharRegex = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const cleanText = (val: string) => val.replace(controlCharRegex, '').trim()

export const aiVerificationCheckSchema = z.object({
  name: z
    .string()
    .transform(cleanText)
    .refine((v) => v.length >= 1 && v.length <= 80, 'Check name is invalid'),
  status: z.enum(AI_CHECK_STATUSES),
  explanation: z
    .string()
    .transform(cleanText)
    .refine((v) => v.length >= 1 && v.length <= 400, 'Check explanation is invalid'),
})

export const aiVerificationAssessmentSchema = z.object({
  decision: z.enum(AI_AUTHORITATIVE_DECISIONS),
  /**
   * How confident the AI is in its final APPROVED or REJECTED decision (0–100).
   */
  decisionConfidence: z.coerce.number().min(0).max(100).optional(),
  /**
   * How strongly the submitted identity/product evidence matches the applicant/listing (0–100).
   * Low matchScore (e.g. 1/100) supports REJECTED — it must NEVER be treated as low confidence in rejection.
   */
  matchScore: z.coerce.number().min(0).max(100).nullable().optional(),
  identityMatchScore: z.coerce.number().min(0).max(100).nullable().optional(),
  /**
   * Legacy single-score alias accepted only as fallback for decisionConfidence.
   */
  confidence: z.coerce.number().min(0).max(100).optional(),
  summary: z
    .string()
    .transform(cleanText)
    .refine((v) => v.length >= 1 && v.length <= 500, 'Summary is invalid'),
  reasons: z
    .array(
      z
        .string()
        .transform(cleanText)
        .refine((v) => v.length >= 1 && v.length <= 300),
    )
    .max(10)
    .default([]),
  checks: z.array(aiVerificationCheckSchema).min(1).max(12),
})

export type AiVerificationCheck = z.infer<typeof aiVerificationCheckSchema>
export type AiVerificationAssessment = z.infer<typeof aiVerificationAssessmentSchema>

export interface AiVerificationOverrideRecord {
  overriddenById: number
  overriddenByLabel: string
  overriddenAt: string
  previousStatus: string
  newStatus: string
  reason: string
}

export interface AiVerificationAuditRecord {
  verificationType: AiVerificationType
  targetId: number | null
  decision: AiVerificationDecision
  /**
   * Backwards-compatible alias for decisionConfidence (0–100).
   */
  confidence: number
  /**
   * How confident the AI is in its final APPROVED or REJECTED decision (0–100).
   */
  decisionConfidence?: number
  /**
   * How strongly the submitted evidence matches the claimed identity or listing (0–100).
   * For profile verification this represents identityMatchScore.
   */
  matchScore?: number | null
  summary: string
  reasons: string[]
  checks: AiVerificationCheck[]
  requiresHumanReview: boolean
  errorState?: boolean
  provider: 'gemini-autonomous'
  model: string
  processedAt: string
  autoApplied: boolean
  override?: AiVerificationOverrideRecord | null
}

export interface DecisionRuleOptions {
  verificationType: AiVerificationType
  targetId?: number | null
  /**
   * Check names that must be present and NOT FAILED for automatic APPROVED.
   */
  requiredChecksForApproval?: ReadonlySet<string>
  /**
   * Check names whose FAILED status is disqualifying and forces automatic REJECTED,
   * regardless of other passing checks (such as face_comparison) or matchScore.
   */
  disqualifyingChecksForRejection?: ReadonlySet<string>
  model?: string
}

export function makeAiErrorAuditRecord(params: {
  verificationType: AiVerificationType
  targetId?: number | null
  summary: string
  reasons: string[]
  checks?: AiVerificationCheck[]
  model?: string
}): AiVerificationAuditRecord {
  return {
    verificationType: params.verificationType,
    targetId: params.targetId ?? null,
    decision: 'AI_ERROR',
    confidence: 0,
    decisionConfidence: 0,
    matchScore: null,
    summary: cleanText(params.summary).slice(0, 500),
    reasons: params.reasons.map((r) => cleanText(r).slice(0, 300)).filter(Boolean),
    checks: params.checks ?? [
      {
        name: 'ai_service_availability',
        status: 'WARNING',
        explanation: cleanText(params.summary).slice(0, 400),
      },
    ],
    requiresHumanReview: true,
    errorState: true,
    provider: 'gemini-autonomous',
    model: params.model ?? AI_VERIFICATION_MODEL,
    processedAt: new Date().toISOString(),
    autoApplied: false,
    override: null,
  }
}

export function makeNeedsReviewAuditRecord(params: {
  verificationType: AiVerificationType
  targetId?: number | null
  summary: string
  reasons: string[]
  checks?: AiVerificationCheck[]
  confidence?: number
  model?: string
}): AiVerificationAuditRecord {
  const conf = Math.round(params.confidence ?? 0)
  return {
    verificationType: params.verificationType,
    targetId: params.targetId ?? null,
    decision: 'NEEDS_REVIEW',
    confidence: conf,
    decisionConfidence: conf,
    matchScore: null,
    summary: cleanText(params.summary).slice(0, 500),
    reasons: params.reasons.map((r) => cleanText(r).slice(0, 300)).filter(Boolean),
    checks: params.checks ?? [
      {
        name: 'ai_service_availability',
        status: 'WARNING',
        explanation: cleanText(params.summary).slice(0, 400),
      },
    ],
    requiresHumanReview: true,
    errorState: false,
    provider: 'gemini-autonomous',
    model: params.model ?? AI_VERIFICATION_MODEL,
    processedAt: new Date().toISOString(),
    autoApplied: false,
    override: null,
  }
}

/**
 * Shared authoritative AI verification decision engine.
 *
 * Normal successful AI assessments always finish with APPROVED or REJECTED and are
 * automatically applied by the service layer. Technical/schema failures return AI_ERROR
 * without fabricating an approval or rejection.
 *
 * Score semantics are strictly separated:
 * - decisionConfidence (0–100): confidence in the final APPROVED or REJECTED verdict.
 * - matchScore (0–100): how strongly the evidence matches the claimed identity or listing.
 *   A low matchScore (e.g. 1/100) NEVER blocks REJECTED.
 */
export function evaluateAiVerificationDecision(
  rawAssessment: unknown,
  options: DecisionRuleOptions,
): AiVerificationAuditRecord {
  const model = options.model ?? AI_VERIFICATION_MODEL

  const parsed = aiVerificationAssessmentSchema.safeParse(rawAssessment)
  if (!parsed.success) {
    return makeAiErrorAuditRecord({
      verificationType: options.verificationType,
      targetId: options.targetId,
      summary: 'AI verification returned an invalid or incomplete response; retry or admin review required.',
      reasons: ['AI response failed structured validation; no automatic decision was fabricated.'],
      model,
    })
  }

  const assessment = parsed.data
  const rawMatchScore = assessment.identityMatchScore ?? assessment.matchScore ?? null
  const matchScore = rawMatchScore === null ? null : Math.round(rawMatchScore)
  const rawDecisionConf = assessment.decisionConfidence ?? assessment.confidence ?? 85
  const decisionConfidence = Math.round(rawDecisionConf)
  const checkByName = new Map(assessment.checks.map((c) => [c.name, c]))

  // 1. Disqualifying or required check failures ALWAYS result in REJECTED.
  //    A passing face_comparison or low matchScore can NEVER override a failed document/policy check.
  const failedDisqualifyingChecks = assessment.checks.filter(
    (c) =>
      c.status === 'FAILED' &&
      (!options.disqualifyingChecksForRejection ||
        options.disqualifyingChecksForRejection.has(c.name) ||
        Boolean(options.requiredChecksForApproval?.has(c.name))),
  )

  if (failedDisqualifyingChecks.length > 0 || assessment.decision === 'REJECTED') {
    const reasons =
      assessment.reasons.length > 0
        ? [...assessment.reasons]
        : failedDisqualifyingChecks.map((c) => c.explanation)
    if (reasons.length === 0) {
      reasons.push(assessment.summary || 'Disqualifying inconsistency detected by AI verification.')
    }

    return {
      verificationType: options.verificationType,
      targetId: options.targetId ?? null,
      decision: 'REJECTED',
      confidence: decisionConfidence,
      decisionConfidence,
      matchScore,
      summary: assessment.summary,
      reasons,
      checks: assessment.checks,
      requiresHumanReview: false,
      errorState: false,
      provider: 'gemini-autonomous',
      model,
      processedAt: new Date().toISOString(),
      autoApplied: true,
      override: null,
    }
  }

  // 2. For APPROVED, verify all required checks are actually present (none omitted).
  if (options.requiredChecksForApproval) {
    const missingRequired = Array.from(options.requiredChecksForApproval).filter(
      (reqName) => !checkByName.has(reqName),
    )
    if (missingRequired.length > 0) {
      return makeAiErrorAuditRecord({
        verificationType: options.verificationType,
        targetId: options.targetId,
        summary: 'AI verification omitted one or more required checks; retry or admin review required.',
        reasons: [`Missing required check(s): ${missingRequired.join(', ')}.`],
        checks: assessment.checks,
        model,
      })
    }
  }

  // 3. Authoritative APPROVED — all required checks completed with no disqualifying failures.
  return {
    verificationType: options.verificationType,
    targetId: options.targetId ?? null,
    decision: 'APPROVED',
    confidence: decisionConfidence,
    decisionConfidence,
    matchScore,
    summary: assessment.summary,
    reasons:
      assessment.reasons.length > 0
        ? assessment.reasons
        : ['All required automated verification checks passed.'],
    checks: assessment.checks,
    requiresHumanReview: false,
    errorState: false,
    provider: 'gemini-autonomous',
    model,
    processedAt: new Date().toISOString(),
    autoApplied: true,
    override: null,
  }
}

export function formatAiRejectionReason(audit: AiVerificationAuditRecord): string {
  const prefix =
    audit.verificationType === 'PROFILE'
      ? 'Automatically rejected by AI verification:'
      : 'Automatically rejected by AI product verification:'
  const detail = audit.reasons[0] || audit.summary || 'Disqualifying inconsistency detected.'
  return `${prefix} ${detail}`.slice(0, 950)
}

export function formatAiApprovalReason(audit: AiVerificationAuditRecord): string {
  const prefix =
    audit.verificationType === 'PROFILE'
      ? 'Automatically approved by AI verification:'
      : 'Automatically approved by AI product verification:'
  const detail = audit.summary || 'All automated verification checks passed.'
  return `${prefix} ${detail}`.slice(0, 950)
}
