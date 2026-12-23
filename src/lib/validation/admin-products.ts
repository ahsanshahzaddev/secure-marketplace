import { z } from 'zod'
import { paginationSchema, positiveIntIdSchema } from './common'
import { categoryNameSchema, LISTING_STATUSES } from './listings'

export const adminReviewQueueQuerySchema = paginationSchema.extend({
  type: z.enum(['ALL', 'NEW_LISTING', 'REVISION']).default('ALL'),
  status: z.enum(['ALL', 'PENDING', 'UNDER_REVIEW']).default('ALL'),
  search: z.string().trim().max(100).optional().default(''),
  sort: z.enum(['oldest', 'newest']).default('oldest'),
})

const reviewExpectedStatusField = z
  .enum(['PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'])
  .optional()

export const adminReviewListingActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('START_REVIEW'),
    expectedStatus: reviewExpectedStatusField,
  }),
  z.object({
    action: z.literal('APPROVE'),
    expectedStatus: reviewExpectedStatusField,
  }),
  z.object({
    action: z.literal('REJECT'),
    expectedStatus: reviewExpectedStatusField,
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear rejection reason (at least 5 characters)')
      .max(1000, 'Rejection reason is too long'),
  }),
  z.object({
    action: z.literal('REQUEST_MORE_INFO'),
    expectedStatus: reviewExpectedStatusField,
    message: z
      .string()
      .trim()
      .min(5, 'Explain what additional information is needed (at least 5 characters)')
      .max(1000, 'Message is too long'),
  }),
  z.object({
    action: z.literal('OVERRIDE_APPROVE'),
    expectedStatus: reviewExpectedStatusField,
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear override reason (at least 5 characters)')
      .max(1000, 'Override reason is too long'),
  }),
  z.object({
    action: z.literal('OVERRIDE_REJECT'),
    expectedStatus: reviewExpectedStatusField,
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear override reason (at least 5 characters)')
      .max(1000, 'Override reason is too long'),
  }),
])

export const adminReviewRevisionActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('START_REVIEW'),
    expectedStatus: reviewExpectedStatusField,
  }),
  z.object({
    action: z.literal('APPROVE'),
    expectedStatus: reviewExpectedStatusField,
    reason: z.string().trim().max(1000, 'Note is too long').optional(),
  }),
  z.object({
    action: z.literal('REJECT'),
    expectedStatus: reviewExpectedStatusField,
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear rejection reason (at least 5 characters)')
      .max(1000, 'Rejection reason is too long'),
  }),
  z.object({
    action: z.literal('REQUEST_MORE_INFO'),
    expectedStatus: reviewExpectedStatusField,
    message: z
      .string()
      .trim()
      .min(5, 'Explain what additional information is needed (at least 5 characters)')
      .max(1000, 'Message is too long'),
  }),
])

const optionalPositiveIntFilter = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : v),
  positiveIntIdSchema.optional(),
)

export const adminProductListQuerySchema = paginationSchema.extend({
  status: z.enum(['ALL', ...LISTING_STATUSES]).default('ALL'),
  categoryId: optionalPositiveIntFilter,
  sellerId: optionalPositiveIntFilter,
  search: z.string().trim().max(100).optional().default(''),
  sort: z.enum(['newest', 'oldest', 'price_asc', 'price_desc']).default('newest'),
})

export const adminRemoveListingSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Provide a removal reason (at least 5 characters)')
    .max(1000, 'Removal reason is too long'),
})

export const adminRestoreListingSchema = z.object({
  note: z.string().trim().max(1000, 'Note is too long').optional().default(''),
})

export const adminCategoryListQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
})

export const adminUpdateCategorySchema = z
  .object({
    name: categoryNameSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => v.name !== undefined || v.isActive !== undefined, {
    message: 'Provide a new name or active state update.',
  })
