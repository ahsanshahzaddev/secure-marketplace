import { z } from 'zod'
import { emailSchema, phoneE164Schema } from './common'

/**
 * Simple, NIST-aligned password policy for users: 12..128 characters,
 * without complex composition rules.
 */
export const userPasswordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters')

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(100, 'Full name is too long'),
    displayName: z
      .string()
      .trim()
      .min(2, 'Enter a display name')
      .max(60, 'Display name is too long'),
    email: emailSchema,
    phone: phoneE164Schema,
    password: userPasswordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
    acceptTerms: z.literal(true, {
      error: 'You must accept the terms and conditions',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128, 'Password is too long'),
})

export const verifyEmailTokenSchema = z.object({
  token: z.string().trim().min(16, 'Invalid verification token').max(256, 'Invalid verification token'),
})

export const resendEmailVerificationSchema = z.object({
  email: emailSchema.optional(),
})

export const verifyPhoneOtpSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
})

export const forgotPasswordSchema = z.object({
  email: emailSchema,
})

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid reset token').max(256, 'Invalid reset token'),
    password: userPasswordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })

export const logoutSchema = z.object({
  all: z.boolean().optional().default(false),
})
