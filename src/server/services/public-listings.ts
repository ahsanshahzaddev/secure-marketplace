import type { Where } from 'payload'
import {
  publicListingQuerySchema,
  type PublicListingSort,
} from '@/lib/validation/public'
import type { ListingCondition } from '@/lib/validation/listings'
import type { Category, Listing, User } from '@/payload-types'
import { toPublicProfileDto, type PublicProfileDto } from './dto'
import { NotFoundError, ValidationError } from './errors'
import { isListingPubliclyVisible, listPublicApprovedListingDocs } from './listings'
import { getPayloadClient } from './payload-client'

export interface PublicCategoryRefDto {
  id: number
  name: string
  slug: string
}

export interface PublicHomepageCategoryTileDto extends PublicCategoryRefDto {
  listingCount: number
}

export interface PublicSellerCardDto {
  id: number
  displayName: string
  isVerified: boolean
  avatarFileId: number | null
  memberSince: string
  activeListingCount: number
}

export interface PublicListingCardDto {
  id: number
  slugId: string
  title: string
  pricePkr: number
  condition: ListingCondition
  category: PublicCategoryRefDto | null
  thumbnailFileId: number | null
  sellerDisplayName: string
  sellerIsVerified: boolean
  createdAt: string
}

export interface PublicListingDetailDto {
  id: number
  slugId: string
  title: string
  description: string
  pricePkr: number
  condition: ListingCondition
  category: PublicCategoryRefDto | null
  photoFileIds: number[]
  seller: PublicSellerCardDto
  createdAt: string
  updatedAt: string
}

export interface PublicListingSearchResponseDto {
  items: PublicListingCardDto[]
  total: number
  page: number
  limit: number
  totalPages: number
  categories: PublicHomepageCategoryTileDto[]
  selectedCategory: PublicCategoryRefDto | null
}

export interface PublicSellerProfileResponseDto {
  profile: PublicProfileDto
  listings: PublicListingCardDto[]
  totalListings: number
}

export interface PublicHomepageDataDto {
  categories: PublicHomepageCategoryTileDto[]
  recentListings: PublicListingCardDto[]
  stats: {
    verifiedActiveListings: number
    activeCategories: number
  }
}

const SORT_MAP: Record<PublicListingSort, string> = {
  newest: '-createdAt',
  price_asc: 'price',
  price_desc: '-price',
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

function slugifyTitle(title: string): string {
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
}

export function makeListingSlugId(id: number, title: string): string {
  const slug = slugifyTitle(title)
  return slug ? `${id}-${slug}` : String(id)
}

export function parseListingSlugOrId(raw: string): number | null {
  const trimmed = raw.trim()
  const match = /^([1-9]\d*)(?:-[a-z0-9-]+)?$/i.exec(trimmed)
  if (!match) return null
  const num = Number(match[1])
  if (!Number.isSafeInteger(num) || num <= 0) return null
  return num
}

function extractCategoryRef(category: number | Category | null | undefined): PublicCategoryRefDto | null {
  if (!category || typeof category !== 'object') return null
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
  }
}

async function fetchPhotoIdsByListingIds(listingIds: number[]): Promise<Map<number, number[]>> {
  const result = new Map<number, number[]>()
  if (listingIds.length === 0) return result

  const payload = await getPayloadClient()
  const filesRes = await payload.find({
    collection: 'stored-files',
    where: {
      and: [
        { listing: { in: listingIds } },
        { kind: { equals: 'LISTING_PHOTO' } },
        { supersededAt: { exists: false } },
      ],
    },
    sort: 'sortOrder',
    limit: Math.max(listingIds.length * 10, 50),
    depth: 0,
    overrideAccess: true,
  })

  for (const file of filesRes.docs) {
    const lid = getRelId(file.listing)
    if (!lid) continue
    const list = result.get(lid) ?? []
    list.push(file.id)
    result.set(lid, list)
  }

  return result
}

function toPublicListingCardDto(doc: Listing, photoIds: number[]): PublicListingCardDto {
  const sellerObj = typeof doc.seller === 'object' && doc.seller !== null ? doc.seller : null

  return {
    id: doc.id,
    slugId: makeListingSlugId(doc.id, doc.title),
    title: doc.title,
    pricePkr: doc.price ?? 0,
    condition: doc.condition ?? 'GOOD',
    category: extractCategoryRef(doc.category),
    thumbnailFileId: photoIds[0] ?? null,
    sellerDisplayName: sellerObj?.displayName ?? 'Verified Seller',
    sellerIsVerified: sellerObj?.accountStatus === 'VERIFIED',
    createdAt: doc.createdAt,
  }
}

async function computePublicCategoryTiles(): Promise<PublicHomepageCategoryTileDto[]> {
  const payload = await getPayloadClient()
  const visibleListings = await listPublicApprovedListingDocs({ limit: 1000 })

  const countsByCategoryId = new Map<number, number>()
  for (const doc of visibleListings) {
    const catId = getRelId(doc.category)
    if (catId) {
      countsByCategoryId.set(catId, (countsByCategoryId.get(catId) ?? 0) + 1)
    }
  }

  if (countsByCategoryId.size === 0) {
    return []
  }

  const categoriesRes = await payload.find({
    collection: 'categories',
    where: {
      and: [
        { isActive: { equals: true } },
        { id: { in: Array.from(countsByCategoryId.keys()) } },
      ],
    },
    sort: 'name',
    limit: 100,
    overrideAccess: true,
  })

  return categoriesRes.docs.map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    listingCount: countsByCategoryId.get(cat.id) ?? 0,
  }))
}

export async function getActiveCategoryBySlug(slug: string): Promise<PublicCategoryRefDto | null> {
  const normalizedSlug = slug.trim().toLowerCase()
  if (!normalizedSlug) return null

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'categories',
    where: {
      and: [
        { isActive: { equals: true } },
        { slug: { equals: normalizedSlug } },
      ],
    },
    limit: 1,
    overrideAccess: true,
  })

  const doc = res.docs[0]
  if (!doc) return null
  return {
    id: doc.id,
    name: doc.name,
    slug: doc.slug,
  }
}

/**
 * Single public catalog query endpoint powering `/browse`, `/category/[slug]`, and `GET /api/listings/public`.
 * Visibility is strictly restricted to APPROVED + ACTIVE listings owned by VERIFIED sellers.
 */
export async function listPublicListings(
  rawQuery: unknown,
): Promise<PublicListingSearchResponseDto> {
  const parsed = publicListingQuerySchema.safeParse(rawQuery ?? {})
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid search parameters')
  }

  const query = parsed.data
  const payload = await getPayloadClient()

  let selectedCategory: PublicCategoryRefDto | null = null
  if (query.category) {
    const numericCatId = /^[1-9]\d*$/.test(query.category) ? Number(query.category) : null
    const catRes = await payload.find({
      collection: 'categories',
      where: {
        and: [
          { isActive: { equals: true } },
          numericCatId
            ? { id: { equals: numericCatId } }
            : { slug: { equals: query.category.toLowerCase() } },
        ],
      },
      limit: 1,
      overrideAccess: true,
    })

    const matchedCategory = catRes.docs[0]
    if (!matchedCategory) {
      const categories = await computePublicCategoryTiles()
      return {
        items: [],
        total: 0,
        page: query.page,
        limit: query.limit,
        totalPages: 0,
        categories,
        selectedCategory: null,
      }
    }

    selectedCategory = {
      id: matchedCategory.id,
      name: matchedCategory.name,
      slug: matchedCategory.slug,
    }
  }

  const whereClauses: Where[] = [
    { status: { equals: 'APPROVED' } },
    { availability: { equals: 'ACTIVE' } },
  ]

  if (selectedCategory) {
    whereClauses.push({ category: { equals: selectedCategory.id } })
  }
  if (query.condition) {
    whereClauses.push({ condition: { equals: query.condition } })
  }
  if (query.minPrice !== undefined) {
    whereClauses.push({ price: { greater_than_equal: query.minPrice } })
  }
  if (query.maxPrice !== undefined) {
    whereClauses.push({ price: { less_than_equal: query.maxPrice } })
  }
  if (query.q) {
    whereClauses.push({ title: { contains: query.q } })
  }

  const [candidates, categories] = await Promise.all([
    payload.find({
      collection: 'listings',
      where: { and: whereClauses },
      sort: SORT_MAP[query.sort],
      limit: 1000,
      depth: 1,
      overrideAccess: true,
    }),
    computePublicCategoryTiles(),
  ])

  const visibleDocs = candidates.docs.filter((doc) => {
    const sellerObj = typeof doc.seller === 'object' && doc.seller !== null ? doc.seller : null
    return isListingPubliclyVisible(doc, sellerObj?.accountStatus ?? null)
  })

  const total = visibleDocs.length
  const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit)
  const start = (query.page - 1) * query.limit
  const pagedDocs = visibleDocs.slice(start, start + query.limit)
  const photosByListingId = await fetchPhotoIdsByListingIds(pagedDocs.map((d) => d.id))

  return {
    items: pagedDocs.map((doc) => toPublicListingCardDto(doc, photosByListingId.get(doc.id) ?? [])),
    total,
    page: query.page,
    limit: query.limit,
    totalPages,
    categories,
    selectedCategory,
  }
}

export async function getHomepageData(): Promise<PublicHomepageDataDto> {
  const [categories, recentResult] = await Promise.all([
    computePublicCategoryTiles(),
    listPublicListings({ sort: 'newest', page: 1, limit: 8 }),
  ])

  return {
    categories,
    recentListings: recentResult.items,
    stats: {
      verifiedActiveListings: recentResult.total,
      activeCategories: categories.length,
    },
  }
}

export async function getPublicListingDetail(rawIdOrSlug: string): Promise<{
  listing: PublicListingDetailDto
  relatedListings: PublicListingCardDto[]
}> {
  const listingId = parseListingSlugOrId(rawIdOrSlug)
  if (!listingId) {
    throw new NotFoundError('Listing not found.')
  }

  const payload = await getPayloadClient()
  const doc = await payload
    .findByID({
      collection: 'listings',
      id: listingId,
      depth: 1,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!doc) {
    throw new NotFoundError('Listing not found.')
  }

  const sellerObj: User | null =
    typeof doc.seller === 'object' && doc.seller !== null ? doc.seller : null

  if (!sellerObj || !isListingPubliclyVisible(doc, sellerObj.accountStatus)) {
    throw new NotFoundError('Listing not found.')
  }

  const categoryId = getRelId(doc.category)

  const [sellerActiveDocs, relatedCandidates] = await Promise.all([
    payload.find({
      collection: 'listings',
      where: {
        and: [
          { seller: { equals: sellerObj.id } },
          { status: { equals: 'APPROVED' } },
          { availability: { equals: 'ACTIVE' } },
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    categoryId
      ? payload.find({
          collection: 'listings',
          where: {
            and: [
              { category: { equals: categoryId } },
              { status: { equals: 'APPROVED' } },
              { availability: { equals: 'ACTIVE' } },
              { id: { not_equals: doc.id } },
            ],
          },
          sort: '-createdAt',
          limit: 12,
          depth: 1,
          overrideAccess: true,
        })
      : Promise.resolve({ docs: [] as Listing[] }),
  ])

  const relatedDocs = relatedCandidates.docs
    .filter((candidate) => {
      if (candidate.id === doc.id) return false
      const candidateSeller =
        typeof candidate.seller === 'object' && candidate.seller !== null
          ? candidate.seller
          : null
      return isListingPubliclyVisible(candidate, candidateSeller?.accountStatus ?? null)
    })
    .slice(0, 4)

  const photosByListingId = await fetchPhotoIdsByListingIds([
    doc.id,
    ...relatedDocs.map((item) => item.id),
  ])

  const relatedListings = relatedDocs.map((item) =>
    toPublicListingCardDto(item, photosByListingId.get(item.id) ?? []),
  )

  const detail: PublicListingDetailDto = {
    id: doc.id,
    slugId: makeListingSlugId(doc.id, doc.title),
    title: doc.title,
    description: doc.description ?? '',
    pricePkr: doc.price ?? 0,
    condition: doc.condition ?? 'GOOD',
    category: extractCategoryRef(doc.category),
    photoFileIds: photosByListingId.get(doc.id) ?? [],
    seller: {
      id: sellerObj.id,
      displayName: sellerObj.displayName,
      isVerified: true,
      avatarFileId: getRelId(sellerObj.avatar),
      memberSince: sellerObj.createdAt,
      activeListingCount: sellerActiveDocs.docs.length,
    },
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }

  return {
    listing: detail,
    relatedListings,
  }
}

export async function getPublicSellerProfile(
  sellerId: number,
): Promise<PublicSellerProfileResponseDto> {
  if (!Number.isSafeInteger(sellerId) || sellerId <= 0) {
    throw new NotFoundError('Seller profile not found.')
  }

  const payload = await getPayloadClient()
  const seller = await payload
    .findByID({
      collection: 'users',
      id: sellerId,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  // Unverified and suspended users are treated identically to nonexistent profiles on public URLs.
  if (!seller || seller.accountStatus !== 'VERIFIED') {
    throw new NotFoundError('Seller profile not found.')
  }

  const listingsRes = await payload.find({
    collection: 'listings',
    where: {
      and: [
        { seller: { equals: seller.id } },
        { status: { equals: 'APPROVED' } },
        { availability: { equals: 'ACTIVE' } },
      ],
    },
    sort: '-createdAt',
    limit: 200,
    depth: 1,
    overrideAccess: true,
  })

  const visibleListings = listingsRes.docs.filter((doc) =>
    isListingPubliclyVisible(doc, seller.accountStatus),
  )
  const photosByListingId = await fetchPhotoIdsByListingIds(visibleListings.map((d) => d.id))

  return {
    profile: toPublicProfileDto(seller),
    listings: visibleListings.map((doc) =>
      toPublicListingCardDto(doc, photosByListingId.get(doc.id) ?? []),
    ),
    totalListings: visibleListings.length,
  }
}
