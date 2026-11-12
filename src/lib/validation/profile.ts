import { z } from 'zod'
import { userPasswordSchema } from './auth'
import { positiveIntIdSchema } from './common'

function nullableTrimmedString(max: number, label: string) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined
      if (val === null) return null
      const trimmed = val.trim()
      return trimmed.length === 0 ? null : trimmed
    })
    .refine(
      (val) => val === undefined || val === null || val.length <= max,
      `${label} must be at most ${max} characters`,
    )
}

/**
 * Strict allow-listed profile update schema.
 * Rejects any attempt to send protected identity/account fields such as
 * email, phone, fullName, role, accountStatus, verifiedAt, or passwordHash.
 */
export const updateProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters')
      .max(60, 'Display name is too long')
      .optional(),
    avatarFileId: z.union([positiveIntIdSchema, z.null()]).optional(),
    bio: nullableTrimmedString(500, 'Bio'),
    city: nullableTrimmedString(80, 'City'),
    showCity: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.displayName !== undefined ||
      data.avatarFileId !== undefined ||
      data.bio !== undefined ||
      data.city !== undefined ||
      data.showCity !== undefined,
    {
      message: 'Provide at least one profile field to update',
    },
  )

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Current password is required')
      .max(128, 'Password is too long'),
    newPassword: userPasswordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: 'New password must be different from your current password',
    path: ['newPassword'],
  })

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
