import { z } from 'zod'
import { paginationSchema } from './common'

export const verificationStatusFilterSchema = z.enum([
  'ALL',
  'SUBMITTED',
  'UNDER_REVIEW',
  'MORE_INFO_REQUIRED',
  'APPROVED',
  'REJECTED',
])

export const adminVerificationListQuerySchema = paginationSchema.extend({
  status: verificationStatusFilterSchema.default('ALL'),
  search: z.string().trim().max(100).optional().default(''),
  sort: z.enum(['newest', 'oldest']).default('newest'),
})

export const reviewApplicationActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('START_REVIEW'),
  }),
  z.object({
    action: z.literal('APPROVE'),
  }),
  z.object({
    action: z.literal('REJECT'),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear rejection reason (at least 5 characters)')
      .max(1000, 'Rejection reason is too long'),
  }),
  z.object({
    action: z.literal('REQUEST_MORE_INFO'),
    message: z
      .string()
      .trim()
      .min(5, 'Explain what additional information is needed (at least 5 characters)')
      .max(1000, 'Message is too long'),
  }),
  z.object({
    action: z.literal('OVERRIDE_APPROVE'),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear override reason (at least 5 characters)')
      .max(1000, 'Override reason is too long'),
  }),
  z.object({
    action: z.literal('OVERRIDE_REJECT'),
    reason: z
      .string()
      .trim()
      .min(5, 'Provide a clear override reason (at least 5 characters)')
      .max(1000, 'Override reason is too long'),
  }),
])

export const adminUserListQuerySchema = paginationSchema.extend({
  status: z
    .enum([
      'ALL',
      'PENDING',
      'UNDER_REVIEW',
      'MORE_INFO_REQUIRED',
      'VERIFIED',
      'REJECTED',
      'SUSPENDED',
    ])
    .default('ALL'),
  role: z.enum(['ALL', 'USER', 'ADMIN']).default('ALL'),
  search: z.string().trim().max(100).optional().default(''),
  sort: z.enum(['newest', 'oldest', 'name']).default('newest'),
})

export const suspendUserSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Provide a suspension reason (at least 5 characters)')
    .max(1000, 'Suspension reason is too long'),
})
