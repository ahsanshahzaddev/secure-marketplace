import {
  createCategorySchema,
  normalizeCategoryKey,
  slugifyCategoryName,
} from '@/lib/validation/listings'
import { defaultRateLimitStore } from '../security/rate-limit'
import { assertVerified, type Actor } from './actor'
import { toCategoryDto, type CategoryDto } from './dto'
import { ConflictError, RateLimitError } from './errors'
import { listPublicApprovedListingDocs } from './listings'
import { getPayloadClient } from './payload-client'

/**
 * Public read of active marketplace categories via the service layer.
 */
export async function listActiveCategories(): Promise<CategoryDto[]> {
  const payload = await getPayloadClient()
  const result = await payload.find({
    collection: 'categories',
    where: { isActive: { equals: true } },
    sort: 'name',
    limit: 100,
    overrideAccess: true,
  })
  return result.docs.map(toCategoryDto)
}

/**
 * Categories selectable by verified sellers (active categories only).
 */
export async function listSelectableCategories(actor: Actor): Promise<CategoryDto[]> {
  assertVerified(actor)
  return listActiveCategories()
}

/**
 * Public marketplace filter categories: only active categories that have
 * at least one publicly visible APPROVED listing (verified, non-suspended seller).
 */
export async function listPublicMarketplaceCategories(): Promise<CategoryDto[]> {
  const payload = await getPayloadClient()
  const visibleListings = await listPublicApprovedListingDocs({ limit: 500 })

  const categoryIds = new Set<number>()
  for (const doc of visibleListings) {
    const catId = typeof doc.category === 'object' && doc.category !== null ? doc.category.id : doc.category
    if (typeof catId === 'number') {
      categoryIds.add(catId)
    }
  }

  if (categoryIds.size === 0) {
    return []
  }

  const categories = await payload.find({
    collection: 'categories',
    where: {
      and: [
        { isActive: { equals: true } },
        { id: { in: Array.from(categoryIds) } },
      ],
    },
    sort: 'name',
    limit: 100,
    overrideAccess: true,
  })

  return categories.docs.map(toCategoryDto)
}

/**
 * Create a dynamic category or return the existing normalized match.
 * Handles concurrent duplicate creation gracefully by re-querying on unique errors.
 */
export async function createDynamicCategory(
  actor: Actor,
  rawInput: unknown,
): Promise<{ category: CategoryDto; created: boolean }> {
  const authed = assertVerified(actor)
  const rate = await defaultRateLimitStore.consume(`category-create:${authed.userId}`, {
    limit: 20,
    windowMs: 60 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const parsed = createCategorySchema.parse(rawInput)
  const normalizedName = normalizeCategoryKey(parsed.name)
  const payload = await getPayloadClient()

  const findByNormalized = async () => {
    const res = await payload.find({
      collection: 'categories',
      where: { normalizedName: { equals: normalizedName } },
      limit: 1,
      overrideAccess: true,
    })
    return res.docs[0] ?? null
  }

  const existing = await findByNormalized()
  if (existing) {
    if (!existing.isActive) {
      throw new ConflictError('This category is currently inactive and cannot be selected.')
    }
    return { category: toCategoryDto(existing), created: false }
  }

  const baseSlug = slugifyCategoryName(parsed.name)
  let slug = baseSlug
  for (let suffix = 2; suffix <= 20; suffix++) {
    const slugHit = await payload.find({
      collection: 'categories',
      where: { slug: { equals: slug } },
      limit: 1,
      overrideAccess: true,
    })
    if (slugHit.docs.length === 0) break
    slug = `${baseSlug}-${suffix}`
  }

  try {
    const created = await payload.create({
      collection: 'categories',
      overrideAccess: true,
      data: {
        name: parsed.name,
        normalizedName,
        slug,
        isActive: true,
        createdBy: authed.userId,
      },
    })
    return { category: toCategoryDto(created), created: true }
  } catch (err) {
    // Handle concurrent creation race on UNIQUE(normalized_name)
    const raced = await findByNormalized()
    if (raced) {
      if (!raced.isActive) {
        throw new ConflictError('This category is currently inactive and cannot be selected.')
      }
      return { category: toCategoryDto(raced), created: false }
    }
    throw err
  }
}
