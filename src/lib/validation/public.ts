import { z } from 'zod'
import { LISTING_CONDITIONS } from './listings'

export const PUBLIC_LISTING_SORTS = ['newest', 'price_asc', 'price_desc'] as const
export type PublicListingSort = (typeof PUBLIC_LISTING_SORTS)[number]

export const MAX_PUBLIC_PRICE_PKR = 1_000_000_000

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') return undefined
  return value
}

const optionalTrimmedString = (max: number, label: string) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(max, `${label} is too long (max ${max} characters)`)
      .optional(),
  )

const optionalPriceSchema = (label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: `${label} must be a whole number` })
      .int(`${label} must be a whole number`)
      .min(0, `${label} cannot be negative`)
      .max(MAX_PUBLIC_PRICE_PKR, `${label} exceeds maximum limit`)
      .optional(),
  )

export const publicListingQuerySchema = z
  .object({
    q: optionalTrimmedString(120, 'Search query'),
    category: optionalTrimmedString(100, 'Category filter'),
    minPrice: optionalPriceSchema('Minimum price'),
    maxPrice: optionalPriceSchema('Maximum price'),
    condition: z.preprocess(emptyToUndefined, z.enum(LISTING_CONDITIONS).optional()),
    sort: z.preprocess(emptyToUndefined, z.enum(PUBLIC_LISTING_SORTS).optional().default('newest')),
    page: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ error: 'Page must be a positive integer' })
        .int('Page must be a positive integer')
        .min(1, 'Page must be at least 1')
        .max(1000, 'Page number is out of range')
        .optional()
        .default(1),
    ),
    limit: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ error: 'Limit must be a positive integer' })
        .int('Limit must be a positive integer')
        .min(1, 'Limit must be at least 1')
        .max(48, 'Limit cannot exceed 48')
        .optional()
        .default(12),
    ),
  })
  .strict()
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    {
      message: 'Minimum price cannot exceed maximum price',
      path: ['maxPrice'],
    },
  )

export type PublicListingQueryInput = z.infer<typeof publicListingQuerySchema>
