import { z } from 'zod'
import { positiveIntIdSchema } from './common'

export const REPORT_TARGET_TYPES = ['LISTING', 'USER', 'CONVERSATION'] as const
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number]

export const REPORT_REASONS = [
  'SCAM_OR_FRAUD',
  'COUNTERFEIT_OR_STOLEN',
  'MISLEADING_INFO',
  'HARASSMENT_OR_ABUSE',
  'PROHIBITED_ITEM',
  'OTHER',
] as const
export type ReportReason = (typeof REPORT_REASONS)[number]

export const REPORT_STATUSES = ['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED'] as const
export type ReportStatus = (typeof REPORT_STATUSES)[number]

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SCAM_OR_FRAUD: 'Scam or fraud',
  COUNTERFEIT_OR_STOLEN: 'Counterfeit or fake item',
  MISLEADING_INFO: 'Misleading listing',
  HARASSMENT_OR_ABUSE: 'Harassment or abuse',
  PROHIBITED_ITEM: 'Prohibited item',
  OTHER: 'Other',
}

export const submitReportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGET_TYPES),
    targetId: positiveIntIdSchema,
    reason: z.enum(REPORT_REASONS),
    details: z
      .string()
      .trim()
      .min(10, 'Provide at least 10 characters explaining the issue')
      .max(1500, 'Details cannot exceed 1,500 characters'),
  })
  .strict()

export type SubmitReportInput = z.infer<typeof submitReportSchema>

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') return undefined
  return value
}

export const adminReportsQuerySchema = z
  .object({
    status: z.preprocess(emptyToUndefined, z.enum(REPORT_STATUSES).optional()),
    targetType: z.preprocess(emptyToUndefined, z.enum(REPORT_TARGET_TYPES).optional()),
    reason: z.preprocess(emptyToUndefined, z.enum(REPORT_REASONS).optional()),
    q: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(120, 'Search query is too long').optional(),
    ),
    page: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(1000).optional().default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(50).optional().default(20),
    ),
  })
  .strict()

export type AdminReportsQueryInput = z.infer<typeof adminReportsQuerySchema>

export const ADMIN_REPORT_ACTIONS = [
  'START_REVIEW',
  'DISMISS',
  'RESOLVE',
  'REMOVE_LISTING',
  'SUSPEND_USER',
] as const
export type AdminReportAction = (typeof ADMIN_REPORT_ACTIONS)[number]

export const adminReviewReportActionSchema = z
  .object({
    action: z.enum(ADMIN_REPORT_ACTIONS),
    resolutionNote: z
      .string()
      .trim()
      .max(1000, 'Note cannot exceed 1,000 characters')
      .optional(),
    expectedStatus: z.enum(REPORT_STATUSES).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.action !== 'START_REVIEW') {
      const note = data.resolutionNote?.trim() ?? ''
      if (note.length < 5) {
        ctx.addIssue({
          code: 'custom',
          path: ['resolutionNote'],
          message: 'Provide a clear resolution reason (at least 5 characters)',
        })
      }
    }
  })

export type AdminReviewReportActionInput = z.infer<typeof adminReviewReportActionSchema>
