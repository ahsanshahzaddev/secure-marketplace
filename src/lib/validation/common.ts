import { z } from 'zod'

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email is too long')

/**
 * Normalize Pakistani local mobile formats (03XXXXXXXXX) or E.164 (+923XXXXXXXXX)
 * into strict E.164 while also allowing other valid international E.164 numbers.
 */
export function normalizePhoneE164(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, '')
  if (/^03\d{9}$/.test(cleaned)) {
    return `+92${cleaned.slice(1)}`
  }
  if (/^923\d{9}$/.test(cleaned)) {
    return `+${cleaned}`
  }
  return cleaned
}

export const phoneE164Schema = z
  .string()
  .transform(normalizePhoneE164)
  .refine(
    (val) => /^\+[1-9]\d{7,14}$/.test(val),
    'Enter a valid phone number in E.164 format (e.g., +923001234567)',
  )

export const cnicSchema = z
  .string()
  .trim()
  .regex(/^\d{5}-\d{7}-\d$/, 'CNIC must match XXXXX-XXXXXXX-X format')

export const strongPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((val) => /[a-z]/.test(val), 'Password must include a lowercase letter')
  .refine((val) => /[A-Z]/.test(val), 'Password must include an uppercase letter')
  .refine((val) => /\d/.test(val), 'Password must include a number')
  .refine((val) => /[^a-zA-Z0-9]/.test(val), 'Password must include a symbol')

export const positiveIntIdSchema = z.coerce.number().int().positive('Invalid resource ID')

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
