import { z } from 'zod'
import { positiveIntIdSchema } from './common'

export const MAX_MESSAGE_LENGTH = 2000

export const messageBodySchema = z
  .string()
  .trim()
  .min(1, 'Message cannot be empty')
  .max(MAX_MESSAGE_LENGTH, `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters`)

export const startConversationSchema = z
  .object({
    listingId: positiveIntIdSchema,
    body: messageBodySchema,
  })
  .strict()

export type StartConversationInput = z.infer<typeof startConversationSchema>

export const sendMessageSchema = z
  .object({
    body: messageBodySchema,
  })
  .strict()

export type SendMessageInput = z.infer<typeof sendMessageSchema>

export const messageStreamQuerySchema = z
  .object({
    afterId: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.coerce
        .number({ error: 'afterId must be a non-negative integer' })
        .int('afterId must be a non-negative integer')
        .min(0, 'afterId cannot be negative')
        .optional()
        .default(0),
    ),
  })
  .strict()
