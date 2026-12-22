import { aiGenerateListingSchema } from '@/lib/validation/listings'
import { MAX_IMAGE_BYTES } from '@/lib/validation/verification'
import {
  generateListingWithGemini,
  type GenerateListingInput,
  type GeneratedListingDraft,
} from '../providers/gemini-listing-generator'
import { defaultRateLimitStore } from '../security/rate-limit'
import { readPrivateFileBytes } from '../storage/files'
import { assertVerified, type Actor } from './actor'
import { listSelectableCategories } from './categories'
import { ForbiddenError, RateLimitError, ValidationError } from './errors'
import { getRelId } from './listings'
import { getPayloadClient } from './payload-client'

const ALLOWED_LISTING_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export interface GenerateListingServiceOptions {
  /**
   * Optional test hook allowing automated tests to mock the Gemini provider call.
   */
  generateDraft?: (input: GenerateListingInput) => Promise<GeneratedListingDraft>
}

/**
 * Generates an editable listing draft from 1–3 seller-owned LISTING_PHOTO files.
 * Enforces verified seller access, per-user rate limiting, strict file ownership,
 * and never saves or publishes a listing.
 */
export async function generateListingDraftFromPhotos(
  actor: Actor,
  rawInput: unknown,
  options: GenerateListingServiceOptions = {},
): Promise<GeneratedListingDraft> {
  const authed = assertVerified(actor)

  const rate = await defaultRateLimitStore.consume(`ai-listing-gen:${authed.userId}`, {
    limit: 10,
    windowMs: 15 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const parsed = aiGenerateListingSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? 'Select 1 to 3 valid uploaded product photos.',
    )
  }

  const payload = await getPayloadClient()
  const images: Array<{ buffer: Buffer; mimeType: string }> = []

  for (const photoId of parsed.data.photoIds) {
    const fileDoc = await payload
      .findByID({ collection: 'stored-files', id: photoId, overrideAccess: true })
      .catch(() => null)

    if (!fileDoc || fileDoc.supersededAt) {
      throw new ValidationError(`Product photo #${photoId} was not found.`)
    }

    const ownerId = getRelId(fileDoc.owner)
    if (ownerId !== authed.userId) {
      throw new ForbiddenError('You can only analyze your own uploaded product photographs.')
    }

    if (fileDoc.kind !== 'LISTING_PHOTO') {
      throw new ValidationError('Only uploaded product photographs can be analyzed by AI.')
    }

    if (
      !ALLOWED_LISTING_IMAGE_MIMES.has(fileDoc.mimeType) ||
      fileDoc.sizeBytes <= 0 ||
      fileDoc.sizeBytes > MAX_IMAGE_BYTES
    ) {
      throw new ValidationError('Selected product photo has an unsupported format or size.')
    }

    let buffer: Buffer
    try {
      buffer = await readPrivateFileBytes(fileDoc.storageKey)
    } catch {
      throw new ValidationError(`Product photo #${photoId} could not be read from storage.`)
    }

    images.push({ buffer, mimeType: fileDoc.mimeType })
  }

  const selectableCategories = await listSelectableCategories(authed)
  const categoryOptions = selectableCategories.map((c) => ({ id: c.id, name: c.name }))

  const runGenerator = options.generateDraft ?? generateListingWithGemini
  return runGenerator({
    images,
    categories: categoryOptions,
  })
}
