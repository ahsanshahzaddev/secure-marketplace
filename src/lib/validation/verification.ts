import { z } from 'zod'
import { cnicSchema, positiveIntIdSchema } from './common'

export const FILE_KINDS = [
  'CNIC_FRONT',
  'CNIC_BACK',
  'SELFIE',
  'AVATAR',
  'LISTING_PHOTO',
  'OWNERSHIP_INVOICE',
  'OWNERSHIP_WARRANTY',
  'OWNERSHIP_PHOTO',
  'OWNERSHIP_OTHER',
] as const

export type FileKind = (typeof FILE_KINDS)[number]

export const fileKindSchema = z.enum(FILE_KINDS)

export const PDF_ALLOWED_FILE_KINDS: ReadonlySet<FileKind> = new Set([
  'OWNERSHIP_INVOICE',
  'OWNERSHIP_WARRANTY',
  'OWNERSHIP_OTHER',
])

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MiB
export const MAX_PDF_BYTES = 8 * 1024 * 1024 // 8 MiB

export function isMinimumAge18(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const dob = new Date(Date.UTC(year, month - 1, day))
  if (
    Number.isNaN(dob.getTime()) ||
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month - 1 ||
    dob.getUTCDate() !== day
  ) {
    return false
  }
  const now = new Date()
  let age = now.getUTCFullYear() - year
  const monthDiff = now.getUTCMonth() + 1 - month
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
    age -= 1
  }
  return age >= 18 && age <= 120
}

export const verificationPersonalInfoSchema = z.object({
  cnicNumber: cnicSchema,
  dateOfBirth: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter date of birth in YYYY-MM-DD format')
    .refine(isMinimumAge18, 'You must be at least 18 years old'),
  address: z
    .string()
    .trim()
    .min(10, 'Enter your complete residential address (at least 10 characters)')
    .max(500, 'Address is too long'),
  city: z.string().trim().min(2, 'Enter your city').max(80, 'City name is too long'),
})

export const submitVerificationSchema = verificationPersonalInfoSchema.extend({
  cnicFrontFileId: positiveIntIdSchema,
  cnicBackFileId: positiveIntIdSchema,
  selfieFileId: positiveIntIdSchema,
  aiFaceComparisonConsent: z.boolean().optional().default(false),
})

export const webauthnRegisterOptionsSchema = z.object({
  deviceLabel: z.string().trim().min(1).max(60).optional(),
})

export const webauthnRegisterVerifySchema = z.object({
  challengeToken: z.string().min(16).max(256),
  deviceLabel: z.string().trim().min(1, 'Enter a device label').max(60, 'Device label is too long'),
  response: z.record(z.string(), z.unknown()),
})
