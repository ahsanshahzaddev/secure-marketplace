import { z } from 'zod'
import { positiveIntIdSchema } from './common'

export const LISTING_CONDITIONS = [
  'NEW',
  'LIKE_NEW',
  'GOOD',
  'FAIR',
  'FOR_PARTS',
] as const

export type ListingCondition = (typeof LISTING_CONDITIONS)[number]

export const LISTING_STATUSES = [
  'DRAFT',
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'REMOVED',
] as const

export type ListingStatus = (typeof LISTING_STATUSES)[number]

export const LISTING_AVAILABILITIES = ['ACTIVE', 'SOLD'] as const
export type ListingAvailability = (typeof LISTING_AVAILABILITIES)[number]

export const EVIDENCE_FILE_KINDS = [
  'OWNERSHIP_INVOICE',
  'OWNERSHIP_WARRANTY',
  'OWNERSHIP_PHOTO',
  'OWNERSHIP_OTHER',
] as const

export const MIN_LISTING_PRICE_PKR = 1
export const MAX_LISTING_PRICE_PKR = 100_000_000

export function cleanCategoryInput(raw: string): string {
  return raw.normalize('NFKC').trim().replace(/\s+/g, ' ')
}

export function normalizeCategoryKey(raw: string): string {
  return cleanCategoryInput(raw).toLowerCase()
}

export function slugifyCategoryName(raw: string): string {
  const cleaned = cleanCategoryInput(raw)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'category'
}

export const categoryNameSchema = z
  .string()
  .transform(cleanCategoryInput)
  .refine((v) => v.length >= 2 && v.length <= 40, 'Category name must be 2 to 40 characters')
  .refine((v) => !/[<>]/.test(v), 'Category name must not contain HTML characters')
  .refine(
    (v) => !/[\u0000-\u001F\u007F]/.test(v),
    'Category name contains invalid control characters',
  )
  .refine(
    (v) => /^[\p{L}\p{N}\s&,-]+$/u.test(v),
    'Category name may only contain letters, numbers, spaces, &, -, and ,',
  )
  .refine(
    (v) => /[\p{L}\p{N}]/u.test(v),
    'Category name cannot consist solely of punctuation',
  )

export const createCategorySchema = z.object({
  name: categoryNameSchema,
})

export const aiGenerateListingSchema = z.object({
  photoIds: z
    .array(positiveIntIdSchema)
    .min(1, 'Select at least 1 uploaded product photo for AI analysis')
    .max(3, 'Select at most 3 uploaded product photos for AI analysis')
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate photo IDs are not allowed'),
})

const plainTextNoControl = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`)
    .refine(
      (v) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(v),
      `${label} contains invalid control characters`,
    )

export const saveListingDraftSchema = z.object({
  title: plainTextNoControl('Title', 2, 120),
  description: z.string().trim().max(4000, 'Description is too long').optional().default(''),
  price: z.coerce
    .number()
    .int('Price must be a whole number (PKR)')
    .min(MIN_LISTING_PRICE_PKR, `Minimum price is PKR ${MIN_LISTING_PRICE_PKR}`)
    .max(MAX_LISTING_PRICE_PKR, `Maximum price is PKR ${MAX_LISTING_PRICE_PKR.toLocaleString()}`)
    .nullable()
    .optional(),
  condition: z.enum(LISTING_CONDITIONS).nullable().optional(),
  categoryId: positiveIntIdSchema.nullable().optional(),
  serialNumber: z.string().trim().max(100, 'Serial number is too long').optional().default(''),
  ownershipNotes: z.string().trim().max(2000, 'Ownership notes are too long').optional().default(''),
  photoIds: z
    .array(positiveIntIdSchema)
    .max(8, 'Maximum 8 product photographs allowed')
    .optional()
    .default([]),
  evidenceFileIds: z
    .array(positiveIntIdSchema)
    .max(10, 'Maximum 10 ownership evidence files allowed')
    .optional()
    .default([]),
})

export const submitListingFieldsSchema = z.object({
  title: plainTextNoControl('Title', 5, 120),
  description: plainTextNoControl('Description', 20, 4000),
  price: z.coerce
    .number()
    .int('Price must be a whole number (PKR)')
    .min(MIN_LISTING_PRICE_PKR, `Minimum price is PKR ${MIN_LISTING_PRICE_PKR}`)
    .max(MAX_LISTING_PRICE_PKR, `Maximum price is PKR ${MAX_LISTING_PRICE_PKR.toLocaleString()}`),
  condition: z.enum(LISTING_CONDITIONS),
  categoryId: positiveIntIdSchema,
  serialNumber: z.string().trim().max(100, 'Serial number is too long').optional().default(''),
  ownershipNotes: z.string().trim().max(2000, 'Ownership notes are too long').optional().default(''),
  photoIds: z
    .array(positiveIntIdSchema)
    .min(1, 'Upload at least 1 product photograph')
    .max(8, 'Maximum 8 product photographs allowed'),
  evidenceFileIds: z
    .array(positiveIntIdSchema)
    .min(
      1,
      'At least one ownership evidence file (invoice, warranty, or ownership photo) is required; a serial number alone is not sufficient.',
    )
    .max(10, 'Maximum 10 ownership evidence files allowed'),
})

export const updateApprovedNonMaterialSchema = z.object({
  price: z.coerce
    .number()
    .int('Price must be a whole number (PKR)')
    .min(MIN_LISTING_PRICE_PKR)
    .max(MAX_LISTING_PRICE_PKR)
    .optional(),
  condition: z.enum(LISTING_CONDITIONS).optional(),
  availability: z.enum(LISTING_AVAILABILITIES).optional(),
})

export const upsertRevisionSchema = z.object({
  title: plainTextNoControl('Title', 5, 120),
  description: plainTextNoControl('Description', 20, 4000),
  categoryId: positiveIntIdSchema,
  serialNumber: z.string().trim().max(100, 'Serial number is too long').optional().default(''),
  ownershipNotes: z.string().trim().max(2000, 'Ownership notes are too long').optional().default(''),
  photoIds: z
    .array(positiveIntIdSchema)
    .min(1, 'At least 1 product photograph is required')
    .max(8, 'Maximum 8 product photographs allowed'),
  evidenceFileIds: z
    .array(positiveIntIdSchema)
    .min(
      1,
      'At least one ownership evidence file is required; a serial number alone is not sufficient.',
    )
    .max(10, 'Maximum 10 ownership evidence files allowed'),
})
