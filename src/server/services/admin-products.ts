import type { Where } from 'payload'
import {
  adminCategoryListQuerySchema,
  adminProductListQuerySchema,
  adminRemoveListingSchema,
  adminRestoreListingSchema,
  adminReviewListingActionSchema,
  adminReviewQueueQuerySchema,
  adminReviewRevisionActionSchema,
  adminUpdateCategorySchema,
} from '@/lib/validation/admin-products'
import { EVIDENCE_FILE_KINDS, normalizeCategoryKey, type ListingAvailability, type ListingCondition, type ListingStatus } from '@/lib/validation/listings'
import type { Category, Listing, ListingRevision, StoredFile, User } from '@/payload-types'
import type { AiVerificationAuditRecord } from '../providers/ai-verification-engine'
import { emailProvider } from '../providers/email'
import { defaultRateLimitStore } from '../security/rate-limit'
import { assertAdmin, type AccountStatus, type Actor } from './actor'
import { type PaginatedResult } from './admin'
import { toCategoryDto, type CategoryDto } from './dto'
import { ConflictError, NotFoundError, RateLimitError, ValidationError } from './errors'
import { toStoredFileDto, type StoredFileDto } from './files'
import { getRelId, resolveListingTransition } from './listings'
import { getPayloadClient, withPayloadTransaction } from './payload-client'
import {
  applyRevision,
  rejectRevision,
  requestRevisionMoreInfo,
  startRevisionReview,
} from './revisions'

const EVIDENCE_KIND_SET = new Set<string>(EVIDENCE_FILE_KINDS)

export type AdminReviewQueueKind = 'NEW_LISTING' | 'REVISION'

export interface AdminProductReviewQueueItemDto {
  kind: AdminReviewQueueKind
  id: number
  listingId: number
  title: string
  currentListingTitle: string | null
  price: number | null
  categoryId: number | null
  categoryName: string | null
  status: 'PENDING' | 'UNDER_REVIEW'
  sellerId: number
  sellerDisplayName: string
  sellerEmail: string
  submittedAt: string
}

export interface AdminListingDecisionDto {
  decision: string
  reason: string
  decidedById: number
  decidedByLabel: string
  decidedAt: string
}

export interface AdminListingSellerSummaryDto {
  id: number
  fullName: string
  displayName: string
  email: string
  phone: string
  accountStatus: AccountStatus
  city: string | null
  createdAt: string
  approvedListingsCount: number
}

export interface AdminProductListItemDto {
  id: number
  title: string
  price: number | null
  condition: ListingCondition | null
  status: ListingStatus
  availability: ListingAvailability
  categoryId: number | null
  categoryName: string | null
  categoryIsActive: boolean
  sellerId: number
  sellerDisplayName: string
  sellerEmail: string
  sellerAccountStatus: AccountStatus
  coverPhotoId: number | null
  submittedAt: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminProductDetailDto {
  id: number
  title: string
  description: string
  price: number | null
  condition: ListingCondition | null
  categoryId: number | null
  categoryName: string | null
  categoryIsActive: boolean
  categoryCreator: { id: number; displayName: string; email: string } | null
  serialNumber: string | null
  ownershipNotes: string | null
  status: ListingStatus
  availability: ListingAvailability
  rejectionReason: string | null
  infoRequestMessage: string | null
  submittedAt: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
  seller: AdminListingSellerSummaryDto
  photos: StoredFileDto[]
  evidenceFiles: StoredFileDto[]
  decisions: AdminListingDecisionDto[]
  revisions: Array<{
    id: number
    title: string
    status: ListingRevision['status']
    reason: string | null
    createdAt: string
    updatedAt: string
    decisions: AdminListingDecisionDto[]
  }>
  activeRevisionId: number | null
  canRestore: boolean
  restoreBlockedReason: string | null
  aiVerification: AiVerificationAuditRecord | null
  canOverrideAiDecision: boolean
}

export interface AdminRevisionReviewDetailDto {
  id: number
  listingId: number
  status: ListingRevision['status']
  reason: string | null
  createdAt: string
  updatedAt: string
  seller: AdminListingSellerSummaryDto
  decisions: AdminListingDecisionDto[]
  current: {
    title: string
    description: string
    price: number | null
    condition: ListingCondition | null
    categoryId: number | null
    categoryName: string | null
    serialNumber: string | null
    ownershipNotes: string | null
    photos: StoredFileDto[]
    evidenceFiles: StoredFileDto[]
  }
  proposed: {
    title: string
    description: string
    categoryId: number | null
    categoryName: string | null
    categoryIsActive: boolean
    categoryCreator: { id: number; displayName: string; email: string } | null
    serialNumber: string | null
    ownershipNotes: string | null
    photos: StoredFileDto[]
    evidenceFiles: StoredFileDto[]
  }
}

export interface AdminCategoryListItemDto extends CategoryDto {
  approvedListingsCount: number
  totalListingsCount: number
  createdByDisplayName: string | null
  createdByEmail: string | null
  createdAt: string
  updatedAt: string
}

async function enforceAdminProductRateLimit(adminId: number, action: string): Promise<void> {
  const rate = await defaultRateLimitStore.consume(`admin-product:${action}:${adminId}`, {
    limit: 60,
    windowMs: 10 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }
}

function mapDecisions(
  raw: Listing['decisions'] | ListingRevision['decisions'] | undefined,
): AdminListingDecisionDto[] {
  const arr = Array.isArray(raw) ? raw : []
  return arr.map((d) => {
    const deciderObj =
      typeof d.decidedBy === 'object' && d.decidedBy !== null ? (d.decidedBy as User) : null
    const decidedById = deciderObj ? deciderObj.id : Number(d.decidedBy)
    const isAutomated =
      d.reason.startsWith('Automatically approved by AI') ||
      d.reason.startsWith('Automatically rejected by AI')
    const decidedByLabel = isAutomated
      ? 'Automated AI Verification (Gemini)'
      : deciderObj
        ? `${deciderObj.displayName} (${deciderObj.email})`
        : `Admin #${decidedById}`
    return {
      decision: d.decision,
      reason: d.reason,
      decidedById,
      decidedByLabel,
      decidedAt: d.decidedAt,
    }
  })
}

async function buildSellerSummary(sellerId: number): Promise<AdminListingSellerSummaryDto> {
  const payload = await getPayloadClient()
  const [sellerDoc, approvedCountRes] = await Promise.all([
    payload
      .findByID({ collection: 'users', id: sellerId, overrideAccess: true })
      .catch(() => null),
    payload.count({
      collection: 'listings',
      where: {
        and: [{ seller: { equals: sellerId } }, { status: { equals: 'APPROVED' } }],
      },
      overrideAccess: true,
    }),
  ])

  if (!sellerDoc) {
    throw new NotFoundError('Seller account not found.')
  }

  return {
    id: sellerDoc.id,
    fullName: sellerDoc.fullName,
    displayName: sellerDoc.displayName,
    email: sellerDoc.email,
    phone: sellerDoc.phone,
    accountStatus: sellerDoc.accountStatus as AccountStatus,
    city: sellerDoc.city ?? null,
    createdAt: sellerDoc.createdAt,
    approvedListingsCount: approvedCountRes.totalDocs,
  }
}

async function getCategoryCreatorInfo(
  category: Category | null,
): Promise<{ id: number; displayName: string; email: string } | null> {
  if (!category) return null
  const creatorRel = category.createdBy
  if (typeof creatorRel === 'object' && creatorRel !== null) {
    return { id: creatorRel.id, displayName: creatorRel.displayName, email: creatorRel.email }
  }
  if (typeof creatorRel === 'number') {
    const payload = await getPayloadClient()
    const user = await payload
      .findByID({ collection: 'users', id: creatorRel, overrideAccess: true })
      .catch(() => null)
    if (user) {
      return { id: user.id, displayName: user.displayName, email: user.email }
    }
  }
  return null
}

function splitStoredFiles(docs: StoredFile[]): {
  photos: StoredFileDto[]
  evidenceFiles: StoredFileDto[]
} {
  const photos = docs
    .filter((f) => f.kind === 'LISTING_PHOTO')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(toStoredFileDto)
  const evidenceFiles = docs
    .filter((f) => EVIDENCE_KIND_SET.has(f.kind))
    .map(toStoredFileDto)
  return { photos, evidenceFiles }
}

function orderStoredFilesByIds(ids: number[], pool: StoredFile[]): StoredFileDto[] {
  const byId = new Map(pool.map((f) => [f.id, f]))
  const ordered: StoredFileDto[] = []
  for (const id of ids) {
    const found = byId.get(id)
    if (found) ordered.push(toStoredFileDto(found))
  }
  return ordered
}

async function checkListingCompletenessForApproval(params: {
  listing: Listing
  sellerAccountStatus: AccountStatus
  category: Category | null
  photosCount: number
  evidenceCount: number
}): Promise<{ ok: boolean; reason: string | null }> {
  const { listing, sellerAccountStatus, category, photosCount, evidenceCount } = params
  if (sellerAccountStatus !== 'VERIFIED') {
    return {
      ok: false,
      reason: `Seller account status is ${sellerAccountStatus}; seller must be VERIFIED.`,
    }
  }
  if (!category || !category.isActive) {
    return {
      ok: false,
      reason: 'Listing category is missing or currently inactive.',
    }
  }
  if (
    !listing.title ||
    listing.title.trim().length < 2 ||
    !listing.description ||
    listing.description.trim().length < 20 ||
    typeof listing.price !== 'number' ||
    listing.price < 1 ||
    !listing.condition
  ) {
    return {
      ok: false,
      reason: 'Listing is missing required title, description, price, or condition.',
    }
  }
  if (photosCount < 1) {
    return { ok: false, reason: 'Listing has no active product photos.' }
  }
  const hasNotes = (listing.ownershipNotes?.trim().length ?? 0) >= 20
  if (evidenceCount < 1 && !hasNotes) {
    return {
      ok: false,
      reason: 'Listing must have ownership evidence files or detailed ownership notes.',
    }
  }
  return { ok: true, reason: null }
}

export async function listAdminProductReviewQueue(
  actor: Actor,
  rawQuery: unknown = {},
): Promise<PaginatedResult<AdminProductReviewQueueItemDto>> {
  assertAdmin(actor)
  const query = adminReviewQueueQuerySchema.parse(rawQuery)
  const payload = await getPayloadClient()

  const statuses: Array<'PENDING' | 'UNDER_REVIEW'> =
    query.status === 'ALL' ? ['PENDING', 'UNDER_REVIEW'] : [query.status]

  const [listingsRes, revisionsRes] = await Promise.all([
    query.type === 'REVISION'
      ? Promise.resolve({ docs: [] as Listing[] })
      : payload.find({
          collection: 'listings',
          where: { status: { in: statuses } },
          depth: 1,
          limit: 500,
          overrideAccess: true,
        }),
    query.type === 'NEW_LISTING'
      ? Promise.resolve({ docs: [] as ListingRevision[] })
      : payload.find({
          collection: 'listing-revisions',
          where: { status: { in: statuses } },
          depth: 2,
          limit: 500,
          overrideAccess: true,
        }),
  ])

  const combined: AdminProductReviewQueueItemDto[] = []

  for (const doc of listingsRes.docs) {
    const sellerObj = typeof doc.seller === 'object' && doc.seller !== null ? doc.seller : null
    const catObj = typeof doc.category === 'object' && doc.category !== null ? doc.category : null
    combined.push({
      kind: 'NEW_LISTING',
      id: doc.id,
      listingId: doc.id,
      title: doc.title,
      currentListingTitle: null,
      price: typeof doc.price === 'number' ? doc.price : null,
      categoryId: getRelId(doc.category),
      categoryName: catObj?.name ?? null,
      status: doc.status as 'PENDING' | 'UNDER_REVIEW',
      sellerId: sellerObj?.id ?? getRelId(doc.seller) ?? 0,
      sellerDisplayName: sellerObj?.displayName ?? 'Seller',
      sellerEmail: sellerObj?.email ?? '',
      submittedAt: doc.submittedAt ?? doc.createdAt,
    })
  }

  for (const rev of revisionsRes.docs) {
    const parentObj =
      typeof rev.listing === 'object' && rev.listing !== null ? (rev.listing as Listing) : null
    const sellerObj =
      parentObj && typeof parentObj.seller === 'object' && parentObj.seller !== null
        ? (parentObj.seller as User)
        : null
    const catObj = typeof rev.category === 'object' && rev.category !== null ? rev.category : null
    combined.push({
      kind: 'REVISION',
      id: rev.id,
      listingId: parentObj?.id ?? getRelId(rev.listing) ?? 0,
      title: rev.title,
      currentListingTitle: parentObj?.title ?? null,
      price: typeof parentObj?.price === 'number' ? parentObj.price : null,
      categoryId: getRelId(rev.category),
      categoryName: catObj?.name ?? null,
      status: rev.status as 'PENDING' | 'UNDER_REVIEW',
      sellerId: sellerObj?.id ?? (parentObj ? getRelId(parentObj.seller) ?? 0 : 0),
      sellerDisplayName: sellerObj?.displayName ?? 'Seller',
      sellerEmail: sellerObj?.email ?? '',
      submittedAt: rev.createdAt,
    })
  }

  const term = query.search.trim().toLowerCase()
  const filtered = term
    ? combined.filter((item) => {
        return (
          item.title.toLowerCase().includes(term) ||
          (item.currentListingTitle?.toLowerCase().includes(term) ?? false) ||
          item.sellerDisplayName.toLowerCase().includes(term) ||
          item.sellerEmail.toLowerCase().includes(term)
        )
      })
    : combined

  filtered.sort((a, b) => {
    const ta = new Date(a.submittedAt).getTime()
    const tb = new Date(b.submittedAt).getTime()
    return query.sort === 'newest' ? tb - ta : ta - tb
  })

  const totalDocs = filtered.length
  const totalPages = Math.max(1, Math.ceil(totalDocs / query.limit))
  const start = (query.page - 1) * query.limit
  const items = filtered.slice(start, start + query.limit)

  return {
    items,
    page: query.page,
    limit: query.limit,
    totalDocs,
    totalPages,
  }
}

export async function getAdminProductDetail(
  actor: Actor,
  listingId: number,
): Promise<AdminProductDetailDto> {
  assertAdmin(actor)
  const payload = await getPayloadClient()

  const listing = await payload
    .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!listing) {
    throw new NotFoundError('Listing not found.')
  }

  const sellerId = getRelId(listing.seller) ?? 0
  const catObj =
    typeof listing.category === 'object' && listing.category !== null ? listing.category : null
  const categoryDoc =
    catObj ??
    (getRelId(listing.category)
      ? await payload
          .findByID({
            collection: 'categories',
            id: getRelId(listing.category)!,
            depth: 1,
            overrideAccess: true,
          })
          .catch(() => null)
      : null)

  const [seller, filesRes, revisionsRes, categoryCreator] = await Promise.all([
    buildSellerSummary(sellerId),
    payload.find({
      collection: 'stored-files',
      where: {
        and: [{ listing: { equals: listing.id } }, { supersededAt: { exists: false } }],
      },
      sort: 'sortOrder',
      limit: 50,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'listing-revisions',
      where: { listing: { equals: listing.id } },
      sort: '-createdAt',
      depth: 1,
      limit: 30,
      overrideAccess: true,
    }),
    getCategoryCreatorInfo(categoryDoc),
  ])

  const { photos, evidenceFiles } = splitStoredFiles(filesRes.docs)

  const activeRevision = revisionsRes.docs.find(
    (r) => r.status === 'PENDING' || r.status === 'UNDER_REVIEW',
  )

  const restoreCheck =
    listing.status === 'REMOVED'
      ? await checkListingCompletenessForApproval({
          listing,
          sellerAccountStatus: seller.accountStatus,
          category: categoryDoc,
          photosCount: photos.length,
          evidenceCount: evidenceFiles.length,
        })
      : { ok: false, reason: 'Only REMOVED listings can be restored.' }

  return {
    id: listing.id,
    title: listing.title,
    description: listing.description ?? '',
    price: typeof listing.price === 'number' ? listing.price : null,
    condition: (listing.condition as ListingCondition | null) ?? null,
    categoryId: categoryDoc?.id ?? null,
    categoryName: categoryDoc?.name ?? null,
    categoryIsActive: categoryDoc?.isActive ?? false,
    categoryCreator,
    serialNumber: listing.serialNumber ?? null,
    ownershipNotes: listing.ownershipNotes ?? null,
    status: listing.status as ListingStatus,
    availability: (listing.availability as ListingAvailability) ?? 'ACTIVE',
    rejectionReason: listing.rejectionReason ?? null,
    infoRequestMessage: listing.infoRequestMessage ?? null,
    submittedAt: listing.submittedAt ?? null,
    approvedAt: listing.approvedAt ?? null,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
    seller,
    photos,
    evidenceFiles,
    decisions: mapDecisions(listing.decisions),
    revisions: revisionsRes.docs.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      reason: r.reason ?? null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      decisions: mapDecisions(r.decisions),
    })),
    activeRevisionId: activeRevision?.id ?? null,
    canRestore: restoreCheck.ok,
    restoreBlockedReason: restoreCheck.reason,
    aiVerification:
      (listing.aiVerification as AiVerificationAuditRecord | null | undefined) ?? null,
    canOverrideAiDecision:
      Boolean(
        (listing.aiVerification as AiVerificationAuditRecord | null | undefined)?.autoApplied,
      ) &&
      (listing.status === 'APPROVED' || listing.status === 'REJECTED'),
  }
}

export async function getAdminRevisionReviewDetail(
  actor: Actor,
  revisionId: number,
): Promise<AdminRevisionReviewDetailDto> {
  assertAdmin(actor)
  const payload = await getPayloadClient()

  const rev = await payload
    .findByID({ collection: 'listing-revisions', id: revisionId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!rev) {
    throw new NotFoundError('Listing revision not found.')
  }

  const listingId = getRelId(rev.listing)
  if (!listingId) {
    throw new NotFoundError('Parent listing not found.')
  }

  const listing = await payload
    .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!listing) {
    throw new NotFoundError('Parent listing not found.')
  }

  const sellerId = getRelId(listing.seller) ?? 0
  const currentCatObj =
    typeof listing.category === 'object' && listing.category !== null ? listing.category : null
  const proposedCatId = getRelId(rev.category)
  const proposedCatObj = proposedCatId
    ? await payload
        .findByID({ collection: 'categories', id: proposedCatId, depth: 1, overrideAccess: true })
        .catch(() => null)
    : null

  const [seller, currentFilesRes, stagedFilesRes, categoryCreator] = await Promise.all([
    buildSellerSummary(sellerId),
    payload.find({
      collection: 'stored-files',
      where: {
        and: [{ listing: { equals: listing.id } }, { supersededAt: { exists: false } }],
      },
      sort: 'sortOrder',
      limit: 50,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'stored-files',
      where: {
        and: [{ revision: { equals: rev.id } }, { supersededAt: { exists: false } }],
      },
      sort: 'sortOrder',
      limit: 50,
      overrideAccess: true,
    }),
    getCategoryCreatorInfo(proposedCatObj),
  ])

  const currentSplit = splitStoredFiles(currentFilesRes.docs)
  const combinedPool = [...currentFilesRes.docs, ...stagedFilesRes.docs]

  const proposedPhotoIds = Array.isArray(rev.proposedPhotoIds)
    ? (rev.proposedPhotoIds as number[])
    : stagedFilesRes.docs.filter((f) => f.kind === 'LISTING_PHOTO').map((f) => f.id)
  const proposedEvidenceIds = Array.isArray(rev.proposedEvidenceIds)
    ? (rev.proposedEvidenceIds as number[])
    : stagedFilesRes.docs.filter((f) => EVIDENCE_KIND_SET.has(f.kind)).map((f) => f.id)

  return {
    id: rev.id,
    listingId: listing.id,
    status: rev.status,
    reason: rev.reason ?? null,
    createdAt: rev.createdAt,
    updatedAt: rev.updatedAt,
    seller,
    decisions: mapDecisions(rev.decisions),
    current: {
      title: listing.title,
      description: listing.description ?? '',
      price: typeof listing.price === 'number' ? listing.price : null,
      condition: (listing.condition as ListingCondition | null) ?? null,
      categoryId: currentCatObj?.id ?? getRelId(listing.category),
      categoryName: currentCatObj?.name ?? null,
      serialNumber: listing.serialNumber ?? null,
      ownershipNotes: listing.ownershipNotes ?? null,
      photos: currentSplit.photos,
      evidenceFiles: currentSplit.evidenceFiles,
    },
    proposed: {
      title: rev.title,
      description: rev.description,
      categoryId: proposedCatObj?.id ?? proposedCatId,
      categoryName: proposedCatObj?.name ?? null,
      categoryIsActive: proposedCatObj?.isActive ?? false,
      categoryCreator,
      serialNumber: rev.serialNumber ?? null,
      ownershipNotes: rev.ownershipNotes ?? null,
      photos: orderStoredFilesByIds(proposedPhotoIds, combinedPool),
      evidenceFiles: orderStoredFilesByIds(proposedEvidenceIds, combinedPool),
    },
  }
}

export async function reviewListingSubmission(
  actor: Actor,
  listingId: number,
  rawInput: unknown,
): Promise<AdminProductDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminProductRateLimit(admin.userId, 'review-listing')
  const input = adminReviewListingActionSchema.parse(rawInput)
  const payload = await getPayloadClient()

  let emailNotice: { to: string; subject: string; text: string } | null = null

  await withPayloadTransaction(payload, async (req) => {
    const listing = await payload
      .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true, req })
      .catch(() => null)
    if (!listing) {
      throw new NotFoundError('Listing not found.')
    }

    if (input.expectedStatus && listing.status !== input.expectedStatus) {
      throw new ConflictError(
        `Listing status changed concurrently (expected ${input.expectedStatus}, found ${listing.status}). Refresh and try again.`,
      )
    }

    if (input.action === 'OVERRIDE_APPROVE' || input.action === 'OVERRIDE_REJECT') {
      const currentAi =
        (listing.aiVerification as AiVerificationAuditRecord | null | undefined) ?? null
      if (
        !currentAi?.autoApplied ||
        (listing.status !== 'APPROVED' && listing.status !== 'REJECTED')
      ) {
        throw new ConflictError(
          'Override is only available for listings that received an automated AI decision.',
        )
      }

      const sellerObj =
        typeof listing.seller === 'object' && listing.seller !== null
          ? (listing.seller as User)
          : null
      const sellerDoc =
        sellerObj ??
        (getRelId(listing.seller)
          ? await payload
              .findByID({
                collection: 'users',
                id: getRelId(listing.seller)!,
                overrideAccess: true,
                req,
              })
              .catch(() => null)
          : null)
      if (!sellerDoc) {
        throw new NotFoundError('Seller account not found.')
      }

      const nextOverrideStatus: ListingStatus =
        input.action === 'OVERRIDE_APPROVE' ? 'APPROVED' : 'REJECTED'

      if (nextOverrideStatus === 'APPROVED') {
        const catId = getRelId(listing.category)
        const categoryDoc = catId
          ? await payload
              .findByID({ collection: 'categories', id: catId, overrideAccess: true, req })
              .catch(() => null)
          : null
        const filesRes = await payload.find({
          collection: 'stored-files',
          where: {
            and: [{ listing: { equals: listing.id } }, { supersededAt: { exists: false } }],
          },
          limit: 50,
          overrideAccess: true,
          req,
        })
        const split = splitStoredFiles(filesRes.docs)
        const completeness = await checkListingCompletenessForApproval({
          listing,
          sellerAccountStatus: sellerDoc.accountStatus as AccountStatus,
          category: categoryDoc,
          photosCount: split.photos.length,
          evidenceCount: split.evidenceFiles.length,
        })
        if (!completeness.ok) {
          throw new ConflictError(completeness.reason ?? 'Listing cannot be approved.')
        }
      }

      const nowIso = new Date().toISOString()
      const existingDecisions = (Array.isArray(listing.decisions) ? listing.decisions : []).map(
        (d) => ({
          decision: d.decision,
          reason: d.reason,
          decidedBy: getRelId(d.decidedBy) ?? admin.userId,
          decidedAt: d.decidedAt,
        }),
      )

      const updatedAi: AiVerificationAuditRecord = {
        ...currentAi,
        override: {
          overriddenById: admin.userId,
          overriddenByLabel: `${admin.displayName} (${admin.email})`,
          overriddenAt: nowIso,
          previousStatus: listing.status,
          newStatus: nextOverrideStatus,
          reason: input.reason,
        },
      }

      await payload.update({
        collection: 'listings',
        id: listing.id,
        overrideAccess: true,
        req,
        data: {
          status: nextOverrideStatus,
          approvedAt: nextOverrideStatus === 'APPROVED' ? nowIso : listing.approvedAt,
          rejectionReason:
            nextOverrideStatus === 'REJECTED' ? `[Admin Override] ${input.reason}` : null,
          infoRequestMessage: null,
          aiVerification: updatedAi as unknown as Record<string, unknown>,
          decisions: [
            ...existingDecisions,
            {
              decision: nextOverrideStatus,
              reason: `[Admin Override] ${input.reason}`,
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })

      emailNotice = {
        to: sellerDoc.email,
        subject:
          nextOverrideStatus === 'APPROVED'
            ? `Your SLX listing "${listing.title}" is approved`
            : `Update on your SLX listing "${listing.title}"`,
        text:
          nextOverrideStatus === 'APPROVED'
            ? `Hello ${sellerDoc.displayName},\n\nAn administrator reviewed and approved your listing "${listing.title}".`
            : `Hello ${sellerDoc.displayName},\n\nAn administrator reviewed and rejected your listing "${listing.title}".\n\nReason: ${input.reason}`,
      }
      return
    }

    const nextStatus = resolveListingTransition(
      listing.status as ListingStatus,
      input.action,
      'ADMIN',
    )

    const sellerObj =
      typeof listing.seller === 'object' && listing.seller !== null ? (listing.seller as User) : null
    const sellerDoc =
      sellerObj ??
      (getRelId(listing.seller)
        ? await payload
            .findByID({
              collection: 'users',
              id: getRelId(listing.seller)!,
              overrideAccess: true,
              req,
            })
            .catch(() => null)
        : null)

    if (!sellerDoc) {
      throw new NotFoundError('Seller account not found.')
    }

    if (input.action === 'APPROVE') {
      const catId = getRelId(listing.category)
      const categoryDoc = catId
        ? await payload
            .findByID({ collection: 'categories', id: catId, overrideAccess: true, req })
            .catch(() => null)
        : null
      const filesRes = await payload.find({
        collection: 'stored-files',
        where: {
          and: [{ listing: { equals: listing.id } }, { supersededAt: { exists: false } }],
        },
        limit: 50,
        overrideAccess: true,
        req,
      })
      const { photos, evidenceFiles } = splitStoredFiles(filesRes.docs)
      const check = await checkListingCompletenessForApproval({
        listing,
        sellerAccountStatus: sellerDoc.accountStatus as AccountStatus,
        category: categoryDoc,
        photosCount: photos.length,
        evidenceCount: evidenceFiles.length,
      })
      if (!check.ok) {
        throw new ConflictError(check.reason ?? 'Listing cannot be approved in its current state.')
      }
    }

    const existingDecisions = (Array.isArray(listing.decisions) ? listing.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))

    const nowIso = new Date().toISOString()

    if (input.action === 'START_REVIEW') {
      await payload.update({
        collection: 'listings',
        id: listing.id,
        overrideAccess: true,
        req,
        data: {
          status: nextStatus,
          decisions: [
            ...existingDecisions,
            {
              decision: 'UNDER_REVIEW',
              reason: 'Started administrator review.',
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })
    } else if (input.action === 'APPROVE') {
      await payload.update({
        collection: 'listings',
        id: listing.id,
        overrideAccess: true,
        req,
        data: {
          status: 'APPROVED',
          approvedAt: listing.approvedAt ?? nowIso,
          rejectionReason: null,
          infoRequestMessage: null,
          decisions: [
            ...existingDecisions,
            {
              decision: 'APPROVED',
              reason: 'Listing approved by administrator.',
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })
      emailNotice = {
        to: sellerDoc.email,
        subject: `SLX: Listing "${listing.title}" approved`,
        text: `Hi ${sellerDoc.displayName},\n\nYour listing "${listing.title}" has been approved and is now ready for the marketplace.\n\nRegards,\nSLX Admin Team`,
      }
    } else if (input.action === 'REJECT') {
      await payload.update({
        collection: 'listings',
        id: listing.id,
        overrideAccess: true,
        req,
        data: {
          status: 'REJECTED',
          rejectionReason: input.reason,
          infoRequestMessage: null,
          decisions: [
            ...existingDecisions,
            {
              decision: 'REJECTED',
              reason: input.reason,
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })
      emailNotice = {
        to: sellerDoc.email,
        subject: `SLX: Listing "${listing.title}" rejected`,
        text: `Hi ${sellerDoc.displayName},\n\nYour listing "${listing.title}" was rejected for the following reason:\n${input.reason}\n\nYou may revise your draft and resubmit for review.\n\nRegards,\nSLX Admin Team`,
      }
    } else {
      await payload.update({
        collection: 'listings',
        id: listing.id,
        overrideAccess: true,
        req,
        data: {
          status: 'DRAFT',
          infoRequestMessage: input.message,
          rejectionReason: null,
          decisions: [
            ...existingDecisions,
            {
              decision: 'MORE_INFO_REQUIRED',
              reason: input.message,
              decidedBy: admin.userId,
              decidedAt: nowIso,
            },
          ],
        },
      })
      emailNotice = {
        to: sellerDoc.email,
        subject: `SLX: More information requested for "${listing.title}"`,
        text: `Hi ${sellerDoc.displayName},\n\nAn administrator requested additional information before approving "${listing.title}":\n${input.message}\n\nYour listing has been returned to DRAFT so you can update and resubmit it.\n\nRegards,\nSLX Admin Team`,
      }
    }
  })

  if (emailNotice) {
    await emailProvider.send(emailNotice)
  }

  return getAdminProductDetail(actor, listingId)
}

export async function reviewListingRevision(
  actor: Actor,
  revisionId: number,
  rawInput: unknown,
): Promise<AdminRevisionReviewDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminProductRateLimit(admin.userId, 'review-revision')
  const input = adminReviewRevisionActionSchema.parse(rawInput)
  const payload = await getPayloadClient()

  const rev = await payload
    .findByID({ collection: 'listing-revisions', id: revisionId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!rev) {
    throw new NotFoundError('Listing revision not found.')
  }

  const listingId = getRelId(rev.listing)
  if (!listingId) {
    throw new NotFoundError('Parent listing not found.')
  }
  const listing = await payload
    .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!listing) {
    throw new NotFoundError('Parent listing not found.')
  }

  const sellerId = getRelId(listing.seller) ?? 0
  const sellerDoc = await payload
    .findByID({ collection: 'users', id: sellerId, overrideAccess: true })
    .catch(() => null)
  if (!sellerDoc) {
    throw new NotFoundError('Seller account not found.')
  }

  if (input.action === 'START_REVIEW') {
    await startRevisionReview(admin, revisionId, { expectedStatus: input.expectedStatus })
  } else if (input.action === 'APPROVE') {
    if (sellerDoc.accountStatus !== 'VERIFIED') {
      throw new ConflictError('Cannot approve a revision when the seller is not VERIFIED.')
    }
    const categoryId = getRelId(rev.category)
    const categoryDoc = categoryId
      ? await payload
          .findByID({ collection: 'categories', id: categoryId, overrideAccess: true })
          .catch(() => null)
      : null
    if (!categoryDoc || !categoryDoc.isActive) {
      throw new ConflictError('Revision targets a missing or inactive category.')
    }
    await applyRevision(admin, revisionId, input.reason || 'Revision approved by administrator.', {
      expectedStatus: input.expectedStatus,
      requireUnderReview: true,
    })
    await emailProvider.send({
      to: sellerDoc.email,
      subject: `SLX: Listing changes for "${rev.title}" approved`,
      text: `Hi ${sellerDoc.displayName},\n\nYour proposed edits for "${rev.title}" have been approved and are now live on your listing.\n\nRegards,\nSLX Admin Team`,
    })
  } else if (input.action === 'REJECT') {
    await rejectRevision(admin, revisionId, input.reason, {
      expectedStatus: input.expectedStatus,
      requireUnderReview: true,
    })
    await emailProvider.send({
      to: sellerDoc.email,
      subject: `SLX: Listing changes for "${listing.title}" rejected`,
      text: `Hi ${sellerDoc.displayName},\n\nYour proposed revision for "${listing.title}" was rejected for the following reason:\n${input.reason}\n\nYour existing approved listing remains unchanged.\n\nRegards,\nSLX Admin Team`,
    })
  } else {
    await requestRevisionMoreInfo(admin, revisionId, input.message, {
      expectedStatus: input.expectedStatus,
    })
    await emailProvider.send({
      to: sellerDoc.email,
      subject: `SLX: More information needed for listing revision "${listing.title}"`,
      text: `Hi ${sellerDoc.displayName},\n\nAn administrator requested more information on your pending revision for "${listing.title}":\n${input.message}\n\nYour approved listing stays live while you update the pending revision.\n\nRegards,\nSLX Admin Team`,
    })
  }

  return getAdminRevisionReviewDetail(actor, revisionId)
}

export async function listAdminProducts(
  actor: Actor,
  rawQuery: unknown = {},
): Promise<PaginatedResult<AdminProductListItemDto>> {
  assertAdmin(actor)
  const query = adminProductListQuerySchema.parse(rawQuery)
  const payload = await getPayloadClient()

  const clauses: Where[] = []
  if (query.status !== 'ALL') {
    clauses.push({ status: { equals: query.status } })
  }
  if (query.categoryId) {
    clauses.push({ category: { equals: query.categoryId } })
  }
  if (query.sellerId) {
    clauses.push({ seller: { equals: query.sellerId } })
  }
  if (query.search) {
    const matchingSellers = await payload.find({
      collection: 'users',
      where: {
        or: [
          { displayName: { contains: query.search } },
          { email: { contains: query.search } },
          { fullName: { contains: query.search } },
        ],
      },
      limit: 100,
      overrideAccess: true,
    })
    const sellerIds = matchingSellers.docs.map((u) => u.id)
    clauses.push({
      or: [
        { title: { contains: query.search } },
        ...(sellerIds.length > 0 ? [{ seller: { in: sellerIds } }] : []),
      ],
    })
  }

  const sortMap: Record<typeof query.sort, string> = {
    newest: '-createdAt',
    oldest: 'createdAt',
    price_asc: 'price',
    price_desc: '-price',
  }

  const res = await payload.find({
    collection: 'listings',
    where: clauses.length > 0 ? { and: clauses } : {},
    page: query.page,
    limit: query.limit,
    sort: sortMap[query.sort],
    depth: 1,
    overrideAccess: true,
  })

  const listingIds = res.docs.map((d) => d.id)
  const photosRes =
    listingIds.length > 0
      ? await payload.find({
          collection: 'stored-files',
          where: {
            and: [
              { listing: { in: listingIds } },
              { kind: { equals: 'LISTING_PHOTO' } },
              { supersededAt: { exists: false } },
            ],
          },
          sort: 'sortOrder',
          limit: listingIds.length * 10,
          overrideAccess: true,
        })
      : { docs: [] as StoredFile[] }

  const coverByListing = new Map<number, number>()
  for (const photo of photosRes.docs) {
    const lid = getRelId(photo.listing)
    if (lid && !coverByListing.has(lid)) {
      coverByListing.set(lid, photo.id)
    }
  }

  const items: AdminProductListItemDto[] = res.docs.map((doc) => {
    const sellerObj =
      typeof doc.seller === 'object' && doc.seller !== null ? (doc.seller as User) : null
    const catObj =
      typeof doc.category === 'object' && doc.category !== null ? (doc.category as Category) : null
    return {
      id: doc.id,
      title: doc.title,
      price: typeof doc.price === 'number' ? doc.price : null,
      condition: (doc.condition as ListingCondition | null) ?? null,
      status: doc.status as ListingStatus,
      availability: (doc.availability as ListingAvailability) ?? 'ACTIVE',
      categoryId: catObj?.id ?? getRelId(doc.category),
      categoryName: catObj?.name ?? null,
      categoryIsActive: catObj?.isActive ?? false,
      sellerId: sellerObj?.id ?? getRelId(doc.seller) ?? 0,
      sellerDisplayName: sellerObj?.displayName ?? 'Seller',
      sellerEmail: sellerObj?.email ?? '',
      sellerAccountStatus: (sellerObj?.accountStatus as AccountStatus) ?? 'PENDING',
      coverPhotoId: coverByListing.get(doc.id) ?? null,
      submittedAt: doc.submittedAt ?? null,
      approvedAt: doc.approvedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }
  })

  return {
    items,
    page: res.page ?? query.page,
    limit: res.limit,
    totalDocs: res.totalDocs,
    totalPages: Math.max(1, res.totalPages),
  }
}

export async function removeListingByAdmin(
  actor: Actor,
  listingId: number,
  rawInput: unknown,
): Promise<AdminProductDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminProductRateLimit(admin.userId, 'remove-listing')
  const input = adminRemoveListingSchema.parse(rawInput)
  const payload = await getPayloadClient()

  let emailNotice: { to: string; subject: string; text: string } | null = null

  await withPayloadTransaction(payload, async (req) => {
    const listing = await payload
      .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true, req })
      .catch(() => null)
    if (!listing) {
      throw new NotFoundError('Listing not found.')
    }

    resolveListingTransition(listing.status as ListingStatus, 'REMOVE', 'ADMIN')

    const sellerObj =
      typeof listing.seller === 'object' && listing.seller !== null ? (listing.seller as User) : null
    const sellerDoc =
      sellerObj ??
      (getRelId(listing.seller)
        ? await payload
            .findByID({
              collection: 'users',
              id: getRelId(listing.seller)!,
              overrideAccess: true,
              req,
            })
            .catch(() => null)
        : null)

    const existingDecisions = (Array.isArray(listing.decisions) ? listing.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))
    const nowIso = new Date().toISOString()

    await payload.update({
      collection: 'listings',
      id: listing.id,
      overrideAccess: true,
      req,
      data: {
        status: 'REMOVED',
        rejectionReason: input.reason,
        decisions: [
          ...existingDecisions,
          {
            decision: 'REMOVED',
            reason: input.reason,
            decidedBy: admin.userId,
            decidedAt: nowIso,
          },
        ],
      },
    })

    // Close any open revisions so removed listings cannot have orphaned queue entries.
    const openRevs = await payload.find({
      collection: 'listing-revisions',
      where: {
        and: [
          { listing: { equals: listing.id } },
          { status: { in: ['PENDING', 'UNDER_REVIEW'] } },
        ],
      },
      limit: 10,
      overrideAccess: true,
      req,
    })
    for (const rev of openRevs.docs) {
      await payload.update({
        collection: 'listing-revisions',
        id: rev.id,
        overrideAccess: true,
        req,
        data: {
          status: 'WITHDRAWN',
          reason: `Closed because parent listing was removed: ${input.reason}`,
        },
      })
    }

    if (sellerDoc) {
      emailNotice = {
        to: sellerDoc.email,
        subject: `SLX: Listing "${listing.title}" removed`,
        text: `Hi ${sellerDoc.displayName},\n\nYour listing "${listing.title}" has been removed by an administrator for the following reason:\n${input.reason}\n\nRegards,\nSLX Admin Team`,
      }
    }
  })

  if (emailNotice) {
    await emailProvider.send(emailNotice)
  }

  return getAdminProductDetail(actor, listingId)
}

export async function restoreListingByAdmin(
  actor: Actor,
  listingId: number,
  rawInput: unknown = {},
): Promise<AdminProductDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminProductRateLimit(admin.userId, 'restore-listing')
  const input = adminRestoreListingSchema.parse(rawInput)
  const payload = await getPayloadClient()

  let emailNotice: { to: string; subject: string; text: string } | null = null

  await withPayloadTransaction(payload, async (req) => {
    const listing = await payload
      .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true, req })
      .catch(() => null)
    if (!listing) {
      throw new NotFoundError('Listing not found.')
    }

    resolveListingTransition(listing.status as ListingStatus, 'RESTORE', 'ADMIN')

    const sellerId = getRelId(listing.seller)
    const sellerDoc = sellerId
      ? await payload
          .findByID({ collection: 'users', id: sellerId, overrideAccess: true, req })
          .catch(() => null)
      : null
    if (!sellerDoc) {
      throw new NotFoundError('Seller account not found.')
    }

    const catId = getRelId(listing.category)
    const categoryDoc = catId
      ? await payload
          .findByID({ collection: 'categories', id: catId, overrideAccess: true, req })
          .catch(() => null)
      : null

    const filesRes = await payload.find({
      collection: 'stored-files',
      where: {
        and: [{ listing: { equals: listing.id } }, { supersededAt: { exists: false } }],
      },
      limit: 50,
      overrideAccess: true,
      req,
    })
    const { photos, evidenceFiles } = splitStoredFiles(filesRes.docs)

    const check = await checkListingCompletenessForApproval({
      listing,
      sellerAccountStatus: sellerDoc.accountStatus as AccountStatus,
      category: categoryDoc,
      photosCount: photos.length,
      evidenceCount: evidenceFiles.length,
    })
    if (!check.ok) {
      throw new ConflictError(check.reason ?? 'Listing cannot be restored.')
    }

    const existingDecisions = (Array.isArray(listing.decisions) ? listing.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))
    const nowIso = new Date().toISOString()

    await payload.update({
      collection: 'listings',
      id: listing.id,
      overrideAccess: true,
      req,
      data: {
        status: 'APPROVED',
        rejectionReason: null,
        decisions: [
          ...existingDecisions,
          {
            decision: 'RESTORED',
            reason: input.note || 'Listing restored to approved status by administrator.',
            decidedBy: admin.userId,
            decidedAt: nowIso,
          },
        ],
      },
    })

    emailNotice = {
      to: sellerDoc.email,
      subject: `SLX: Listing "${listing.title}" restored`,
      text: `Hi ${sellerDoc.displayName},\n\nYour listing "${listing.title}" has been restored by an administrator.\n\nRegards,\nSLX Admin Team`,
    }
  })

  if (emailNotice) {
    await emailProvider.send(emailNotice)
  }

  return getAdminProductDetail(actor, listingId)
}

export async function listAdminCategories(
  actor: Actor,
  rawQuery: unknown = {},
): Promise<AdminCategoryListItemDto[]> {
  assertAdmin(actor)
  const query = adminCategoryListQuerySchema.parse(rawQuery)
  const payload = await getPayloadClient()

  const [categoriesRes, listingsRes] = await Promise.all([
    payload.find({
      collection: 'categories',
      sort: 'name',
      depth: 1,
      limit: 500,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'listings',
      limit: 2000,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const counts = new Map<number, { approved: number; total: number }>()
  for (const listing of listingsRes.docs) {
    const catId = getRelId(listing.category)
    if (!catId) continue
    const entry = counts.get(catId) ?? { approved: 0, total: 0 }
    entry.total += 1
    if (listing.status === 'APPROVED') {
      entry.approved += 1
    }
    counts.set(catId, entry)
  }

  const term = query.search.trim().toLowerCase()
  const filtered = term
    ? categoriesRes.docs.filter(
        (c) => c.name.toLowerCase().includes(term) || c.slug.toLowerCase().includes(term),
      )
    : categoriesRes.docs

  return filtered.map((cat) => {
    const creator = typeof cat.createdBy === 'object' && cat.createdBy !== null ? cat.createdBy : null
    const stats = counts.get(cat.id) ?? { approved: 0, total: 0 }
    return {
      ...toCategoryDto(cat),
      approvedListingsCount: stats.approved,
      totalListingsCount: stats.total,
      createdByDisplayName: creator?.displayName ?? null,
      createdByEmail: creator?.email ?? null,
      createdAt: cat.createdAt,
      updatedAt: cat.updatedAt,
    }
  })
}

export async function updateAdminCategory(
  actor: Actor,
  categoryId: number,
  rawInput: unknown,
): Promise<CategoryDto> {
  const admin = assertAdmin(actor)
  await enforceAdminProductRateLimit(admin.userId, 'update-category')
  const input = adminUpdateCategorySchema.parse(rawInput)
  const payload = await getPayloadClient()

  const existing = await payload
    .findByID({ collection: 'categories', id: categoryId, overrideAccess: true })
    .catch(() => null)
  if (!existing) {
    throw new NotFoundError('Category not found.')
  }

  const updateData: {
    name?: string
    normalizedName?: string
    isActive?: boolean
  } = {}

  if (input.name !== undefined) {
    const normalizedName = normalizeCategoryKey(input.name)
    const duplicate = await payload.find({
      collection: 'categories',
      where: {
        and: [{ normalizedName: { equals: normalizedName } }, { id: { not_equals: categoryId } }],
      },
      limit: 1,
      overrideAccess: true,
    })
    if (duplicate.docs.length > 0) {
      throw new ConflictError(`Category name "${duplicate.docs[0]!.name}" already exists.`)
    }
    updateData.name = input.name
    updateData.normalizedName = normalizedName
    // Preserve existing slug intentionally so category URLs/bookmarks stay stable.
  }

  if (input.isActive !== undefined) {
    updateData.isActive = input.isActive
  }

  const updated = await payload.update({
    collection: 'categories',
    id: categoryId,
    overrideAccess: true,
    data: updateData,
  })

  return toCategoryDto(updated)
}

export async function deleteAdminCategory(actor: Actor, categoryId: number): Promise<void> {
  const admin = assertAdmin(actor)
  await enforceAdminProductRateLimit(admin.userId, 'delete-category')
  const payload = await getPayloadClient()

  const existing = await payload
    .findByID({ collection: 'categories', id: categoryId, overrideAccess: true })
    .catch(() => null)
  if (!existing) {
    throw new NotFoundError('Category not found.')
  }

  const [listingRefs, revisionRefs] = await Promise.all([
    payload.count({
      collection: 'listings',
      where: { category: { equals: categoryId } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'listing-revisions',
      where: { category: { equals: categoryId } },
      overrideAccess: true,
    }),
  ])

  if (listingRefs.totalDocs > 0 || revisionRefs.totalDocs > 0) {
    throw new ConflictError(
      'Cannot delete a category referenced by existing listings or revisions. Deactivate it instead.',
    )
  }

  await payload.delete({
    collection: 'categories',
    id: categoryId,
    overrideAccess: true,
  })
}

export { ValidationError }
