import type { PayloadRequest, Where } from 'payload'
import {
  EVIDENCE_FILE_KINDS,
  saveListingDraftSchema,
  submitListingFieldsSchema,
  updateApprovedNonMaterialSchema,
  type ListingAvailability,
  type ListingCondition,
  type ListingStatus,
} from '@/lib/validation/listings'
import type { Category, Listing, ListingRevision, StoredFile, User } from '@/payload-types'
import {
  formatAiApprovalReason,
  formatAiRejectionReason,
  makeAiErrorAuditRecord,
  type AiVerificationAuditRecord,
} from '../providers/ai-verification-engine'
import {
  runAutonomousProductVerification,
  type ProductAiFileInput,
  type RunProductAiVerificationInput,
} from '../providers/gemini-product-verification'
import { defaultRateLimitStore } from '../security/rate-limit'
import { readPrivateFileBytes } from '../storage/files'
import { assertAdmin, assertOwner, assertVerified, type Actor } from './actor'
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from './errors'
import { markFilesSuperseded, toStoredFileDto, type StoredFileDto } from './files'
import { getPayloadClient, withPayloadTransaction } from './payload-client'

export type ListingAction =
  | 'SUBMIT'
  | 'WITHDRAW'
  | 'START_REVIEW'
  | 'APPROVE'
  | 'REJECT'
  | 'REQUEST_MORE_INFO'
  | 'EDIT_TO_DRAFT'
  | 'REMOVE'
  | 'RESTORE'

const LISTING_TRANSITIONS: Record<
  ListingStatus,
  Partial<Record<ListingAction, { next: ListingStatus; role: 'SELLER' | 'ADMIN' }>>
> = {
  DRAFT: {
    SUBMIT: { next: 'PENDING', role: 'SELLER' },
  },
  PENDING: {
    WITHDRAW: { next: 'DRAFT', role: 'SELLER' },
    START_REVIEW: { next: 'UNDER_REVIEW', role: 'ADMIN' },
  },
  UNDER_REVIEW: {
    APPROVE: { next: 'APPROVED', role: 'ADMIN' },
    REJECT: { next: 'REJECTED', role: 'ADMIN' },
    REQUEST_MORE_INFO: { next: 'DRAFT', role: 'ADMIN' },
  },
  REJECTED: {
    EDIT_TO_DRAFT: { next: 'DRAFT', role: 'SELLER' },
  },
  APPROVED: {
    REMOVE: { next: 'REMOVED', role: 'ADMIN' },
  },
  REMOVED: {
    RESTORE: { next: 'APPROVED', role: 'ADMIN' },
  },
}

export function resolveListingTransition(
  currentStatus: ListingStatus,
  action: ListingAction,
  actorRole: 'SELLER' | 'ADMIN',
): ListingStatus {
  const rule = LISTING_TRANSITIONS[currentStatus]?.[action]
  if (!rule) {
    throw new ConflictError(`Cannot perform ${action} when listing status is ${currentStatus}.`)
  }
  if (rule.role !== actorRole) {
    throw new ForbiddenError(`Action ${action} is restricted to ${rule.role}.`)
  }
  return rule.next
}

export interface SellerListingRevisionSummaryDto {
  id: number
  title: string
  description: string
  categoryId: number
  categoryName: string | null
  serialNumber: string | null
  ownershipNotes: string | null
  status: ListingRevision['status']
  reason: string | null
  photos: StoredFileDto[]
  evidenceFiles: StoredFileDto[]
  createdAt: string
  updatedAt: string
}

export interface SellerListingDto {
  id: number
  sellerId: number
  title: string
  description: string
  price: number | null
  condition: ListingCondition | null
  categoryId: number | null
  categoryName: string | null
  serialNumber: string | null
  ownershipNotes: string | null
  status: ListingStatus
  availability: ListingAvailability
  rejectionReason: string | null
  infoRequestMessage: string | null
  coverPhotoId: number | null
  photos: StoredFileDto[]
  evidenceFiles: StoredFileDto[]
  activeRevision: SellerListingRevisionSummaryDto | null
  latestRejectedRevision: SellerListingRevisionSummaryDto | null
  submittedAt: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

const EVIDENCE_KIND_SET = new Set<string>(EVIDENCE_FILE_KINDS)

async function assertOwnedListingFiles(params: {
  sellerId: number
  listingId?: number
  revisionId?: number
  photoIds: number[]
  evidenceFileIds: number[]
  allowAttachedToLiveListingId?: number
}): Promise<{ photos: StoredFile[]; evidence: StoredFile[] }> {
  const payload = await getPayloadClient()
  const uniquePhotoIds = Array.from(new Set(params.photoIds))
  const uniqueEvidenceIds = Array.from(new Set(params.evidenceFileIds))

  const loadAndValidate = async (
    ids: number[],
    expectedMode: 'PHOTO' | 'EVIDENCE',
  ): Promise<StoredFile[]> => {
    const docs: StoredFile[] = []
    for (const fileId of ids) {
      const doc = await payload
        .findByID({ collection: 'stored-files', id: fileId, overrideAccess: true })
        .catch(() => null)
      if (!doc || doc.supersededAt) {
        throw new ValidationError(`File #${fileId} is missing or no longer active.`)
      }
      if (getRelId(doc.owner) !== params.sellerId) {
        throw new ForbiddenError(`You do not own file #${fileId}.`)
      }
      if (expectedMode === 'PHOTO' && doc.kind !== 'LISTING_PHOTO') {
        throw new ValidationError(`File #${fileId} is not a product photograph.`)
      }
      if (expectedMode === 'EVIDENCE' && !EVIDENCE_KIND_SET.has(doc.kind)) {
        throw new ValidationError(`File #${fileId} is not an ownership evidence document.`)
      }
      if (getRelId(doc.application)) {
        throw new ValidationError(`File #${fileId} belongs to a verification application.`)
      }

      const attachedListingId = getRelId(doc.listing)
      const attachedRevisionId = getRelId(doc.revision)

      if (attachedListingId) {
        const allowedSameListing =
          attachedListingId === params.listingId ||
          attachedListingId === params.allowAttachedToLiveListingId
        if (!allowedSameListing) {
          throw new ValidationError(`File #${fileId} is already attached to another listing.`)
        }
      }

      if (attachedRevisionId && attachedRevisionId !== params.revisionId) {
        throw new ValidationError(`File #${fileId} is attached to another revision.`)
      }

      docs.push(doc)
    }
    return docs
  }

  const [photos, evidence] = await Promise.all([
    loadAndValidate(uniquePhotoIds, 'PHOTO'),
    loadAndValidate(uniqueEvidenceIds, 'EVIDENCE'),
  ])
  return { photos, evidence }
}

async function assertSelectableActiveCategory(categoryId: number): Promise<Category> {
  const payload = await getPayloadClient()
  const cat = await payload
    .findByID({ collection: 'categories', id: categoryId, overrideAccess: true })
    .catch(() => null)
  if (!cat) {
    throw new ValidationError('Selected category does not exist.')
  }
  if (!cat.isActive) {
    throw new ValidationError('Selected category is inactive and cannot be used.')
  }
  return cat
}

function mapRevisionSummary(
  rev: ListingRevision,
  revFiles: StoredFile[],
  liveFiles: StoredFile[],
): SellerListingRevisionSummaryDto {
  const catObj = typeof rev.category === 'object' && rev.category !== null ? rev.category : null
  const allCandidateFiles = [...revFiles, ...liveFiles]
  const byId = new Map(allCandidateFiles.map((f) => [f.id, f]))

  const proposedPhotoIds = Array.isArray(rev.proposedPhotoIds)
    ? (rev.proposedPhotoIds as number[])
    : revFiles.filter((f) => f.kind === 'LISTING_PHOTO').map((f) => f.id)
  const proposedEvidenceIds = Array.isArray(rev.proposedEvidenceIds)
    ? (rev.proposedEvidenceIds as number[])
    : revFiles.filter((f) => EVIDENCE_KIND_SET.has(f.kind)).map((f) => f.id)

  const photos = proposedPhotoIds
    .map((id) => byId.get(id))
    .filter((f): f is StoredFile => Boolean(f))
    .map(toStoredFileDto)
  const evidenceFiles = proposedEvidenceIds
    .map((id) => byId.get(id))
    .filter((f): f is StoredFile => Boolean(f))
    .map(toStoredFileDto)

  const decisions = Array.isArray(rev.decisions) ? rev.decisions : []
  const lastDecision = decisions[decisions.length - 1]

  return {
    id: rev.id,
    title: rev.title,
    description: rev.description,
    categoryId: catObj ? catObj.id : Number(rev.category),
    categoryName: catObj?.name ?? null,
    serialNumber: rev.serialNumber ?? null,
    ownershipNotes: rev.ownershipNotes ?? null,
    status: rev.status,
    reason: rev.reason ?? (lastDecision?.decision === 'REJECTED' ? lastDecision.reason : null),
    photos,
    evidenceFiles,
    createdAt: rev.createdAt,
    updatedAt: rev.updatedAt,
  }
}

async function buildSellerListingDto(listing: Listing): Promise<SellerListingDto> {
  const payload = await getPayloadClient()
  const catObj = typeof listing.category === 'object' && listing.category !== null ? listing.category : null

  const [filesRes, revsRes] = await Promise.all([
    payload.find({
      collection: 'stored-files',
      where: {
        and: [
          { listing: { equals: listing.id } },
          { supersededAt: { exists: false } },
        ],
      },
      sort: 'sortOrder',
      limit: 30,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'listing-revisions',
      where: { listing: { equals: listing.id } },
      sort: '-createdAt',
      depth: 1,
      limit: 10,
      overrideAccess: true,
    }),
  ])

  const photos = filesRes.docs
    .filter((f) => f.kind === 'LISTING_PHOTO')
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(toStoredFileDto)
  const evidenceFiles = filesRes.docs
    .filter((f) => EVIDENCE_KIND_SET.has(f.kind))
    .map(toStoredFileDto)

  const openRevDoc = revsRes.docs.find((r) => r.status === 'PENDING' || r.status === 'UNDER_REVIEW')
  const rejectedRevDoc = !openRevDoc ? revsRes.docs.find((r) => r.status === 'REJECTED') : undefined

  const loadRevDto = async (rev: ListingRevision | undefined) => {
    if (!rev) return null
    const revFilesRes = await payload.find({
      collection: 'stored-files',
      where: {
        and: [
          { revision: { equals: rev.id } },
          { supersededAt: { exists: false } },
        ],
      },
      sort: 'sortOrder',
      limit: 30,
      overrideAccess: true,
    })
    return mapRevisionSummary(rev, revFilesRes.docs, filesRes.docs)
  }

  const [activeRevision, latestRejectedRevision] = await Promise.all([
    loadRevDto(openRevDoc),
    loadRevDto(rejectedRevDoc),
  ])

  return {
    id: listing.id,
    sellerId: getRelId(listing.seller) ?? 0,
    title: listing.title,
    description: listing.description ?? '',
    price: typeof listing.price === 'number' ? listing.price : null,
    condition: listing.condition ?? null,
    categoryId: catObj ? catObj.id : getRelId(listing.category),
    categoryName: catObj?.name ?? null,
    serialNumber: listing.serialNumber ?? null,
    ownershipNotes: listing.ownershipNotes ?? null,
    status: listing.status,
    availability: listing.availability,
    rejectionReason: listing.rejectionReason ?? null,
    infoRequestMessage: listing.infoRequestMessage ?? null,
    coverPhotoId: photos[0]?.id ?? null,
    photos,
    evidenceFiles,
    activeRevision,
    latestRejectedRevision,
    submittedAt: listing.submittedAt ?? null,
    approvedAt: listing.approvedAt ?? null,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
  }
}

async function syncListingFiles(params: {
  listingId: number
  sellerId: number
  photoIds: number[]
  evidenceFileIds: number[]
  req?: PayloadRequest
}): Promise<void> {
  const payload = await getPayloadClient()
  const existingFiles = await payload.find({
    collection: 'stored-files',
    where: {
      and: [
        { listing: { equals: params.listingId } },
        { supersededAt: { exists: false } },
      ],
    },
    limit: 50,
    overrideAccess: true,
    req: params.req,
  })

  const desiredPhotos = Array.from(new Set(params.photoIds))
  const desiredEvidence = Array.from(new Set(params.evidenceFileIds))
  const desiredAll = new Set([...desiredPhotos, ...desiredEvidence])

  for (let i = 0; i < desiredPhotos.length; i++) {
    await payload.update({
      collection: 'stored-files',
      id: desiredPhotos[i]!,
      overrideAccess: true,
      req: params.req,
      data: { listing: params.listingId, sortOrder: i },
    })
  }

  for (let i = 0; i < desiredEvidence.length; i++) {
    await payload.update({
      collection: 'stored-files',
      id: desiredEvidence[i]!,
      overrideAccess: true,
      req: params.req,
      data: { listing: params.listingId, sortOrder: i },
    })
  }

  const removedIds = existingFiles.docs
    .filter((f) => !desiredAll.has(f.id))
    .map((f) => f.id)
  if (removedIds.length > 0) {
    await markFilesSuperseded(removedIds, params.req)
  }
}

export async function listSellerListings(
  actor: Actor,
  statusFilter?: string,
): Promise<SellerListingDto[]> {
  const authed = assertVerified(actor)
  const payload = await getPayloadClient()

  const conditions: Where[] = [{ seller: { equals: authed.userId } }]
  if (
    statusFilter &&
    statusFilter !== 'ALL' &&
    ['DRAFT', 'PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED'].includes(statusFilter)
  ) {
    conditions.push({ status: { equals: statusFilter } })
  }

  const res = await payload.find({
    collection: 'listings',
    where: conditions.length === 1 ? conditions[0] : { and: conditions },
    sort: '-updatedAt',
    depth: 1,
    limit: 50,
    overrideAccess: true,
  })

  return Promise.all(res.docs.map(buildSellerListingDto))
}

export async function getSellerListing(actor: Actor, listingId: number): Promise<SellerListingDto> {
  assertVerified(actor)
  const payload = await getPayloadClient()
  const listing = await payload
    .findByID({ collection: 'listings', id: listingId, depth: 1, overrideAccess: true })
    .catch(() => null)
  if (!listing) {
    throw new NotFoundError('Listing not found.')
  }
  assertOwner(actor, getRelId(listing.seller) ?? 0)
  return buildSellerListingDto(listing)
}

export async function createListingDraft(
  actor: Actor,
  rawInput: unknown,
): Promise<SellerListingDto> {
  const authed = assertVerified(actor)
  const input = saveListingDraftSchema.parse(rawInput)

  if (input.categoryId) {
    await assertSelectableActiveCategory(input.categoryId)
  }
  await assertOwnedListingFiles({
    sellerId: authed.userId,
    photoIds: input.photoIds,
    evidenceFileIds: input.evidenceFileIds,
  })

  const payload = await getPayloadClient()
  const createdId = await withPayloadTransaction(payload, async (req) => {
    const created = await payload.create({
      collection: 'listings',
      overrideAccess: true,
      req,
      data: {
        seller: authed.userId,
        title: input.title,
        description: input.description || undefined,
        price: input.price ?? undefined,
        condition: input.condition ?? undefined,
        category: input.categoryId ?? undefined,
        serialNumber: input.serialNumber || undefined,
        ownershipNotes: input.ownershipNotes || undefined,
        status: 'DRAFT',
        availability: 'ACTIVE',
      },
    })

    await syncListingFiles({
      listingId: created.id,
      sellerId: authed.userId,
      photoIds: input.photoIds,
      evidenceFileIds: input.evidenceFileIds,
      req,
    })

    return created.id
  })

  return getSellerListing(actor, createdId)
}

export async function updateListingDraft(
  actor: Actor,
  listingId: number,
  rawInput: unknown,
): Promise<SellerListingDto> {
  const authed = assertVerified(actor)
  const input = saveListingDraftSchema.parse(rawInput)
  const payload = await getPayloadClient()

  const existing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!existing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(existing.seller) ?? 0)

  if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
    throw new ConflictError(
      'Only DRAFT or REJECTED listings can be edited directly. Approved listings use revisions for material edits.',
    )
  }

  const nextStatus =
    existing.status === 'REJECTED'
      ? resolveListingTransition('REJECTED', 'EDIT_TO_DRAFT', 'SELLER')
      : 'DRAFT'

  if (input.categoryId) {
    await assertSelectableActiveCategory(input.categoryId)
  }
  await assertOwnedListingFiles({
    sellerId: authed.userId,
    listingId,
    photoIds: input.photoIds,
    evidenceFileIds: input.evidenceFileIds,
  })

  await withPayloadTransaction(payload, async (req) => {
    await payload.update({
      collection: 'listings',
      id: listingId,
      overrideAccess: true,
      req,
      data: {
        title: input.title,
        description: input.description || null,
        price: input.price ?? null,
        condition: input.condition ?? null,
        category: input.categoryId ?? null,
        serialNumber: input.serialNumber || null,
        ownershipNotes: input.ownershipNotes || null,
        status: nextStatus,
      },
    })

    await syncListingFiles({
      listingId,
      sellerId: authed.userId,
      photoIds: input.photoIds,
      evidenceFileIds: input.evidenceFileIds,
      req,
    })
  })

  return getSellerListing(actor, listingId)
}

function validateEvidenceNotesRule(evidenceDocs: StoredFile[], ownershipNotes: string): void {
  const hasStrongDoc = evidenceDocs.some((d) => d.kind !== 'OWNERSHIP_OTHER')
  if (!hasStrongDoc && ownershipNotes.trim().length < 10) {
    throw new ValidationError(
      'When submitting "Other" ownership evidence without an invoice, warranty, or ownership photo, provide an explanatory note of at least 10 characters.',
    )
  }
}

export interface SubmitListingOptions {
  /**
   * Optional test hook allowing automated tests to mock autonomous product AI verification.
   */
  runProductAi?: (input: RunProductAiVerificationInput) => Promise<AiVerificationAuditRecord>
  /**
   * Skip autonomous AI execution (leaves listing PENDING for manual review).
   */
  skipAi?: boolean
}

export async function submitListingForReview(
  actor: Actor,
  listingId: number,
  rawInput?: unknown,
  options: SubmitListingOptions = {},
): Promise<SellerListingDto> {
  const authed = assertVerified(actor)
  const rate = await defaultRateLimitStore.consume(`listing-submit:${authed.userId}`, {
    limit: 20,
    windowMs: 60 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const payload = await getPayloadClient()
  const existing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!existing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(existing.seller) ?? 0)

  // Allow submitting directly from REJECTED by moving REJECTED -> DRAFT -> PENDING cleanly
  if (existing.status === 'REJECTED') {
    resolveListingTransition('REJECTED', 'EDIT_TO_DRAFT', 'SELLER')
  } else {
    resolveListingTransition(existing.status, 'SUBMIT', 'SELLER')
  }

  // If caller provided updated form fields, validate those; otherwise validate persisted draft fields.
  let submissionSource: unknown = rawInput
  if (!submissionSource) {
    const attached = await payload.find({
      collection: 'stored-files',
      where: {
        and: [{ listing: { equals: listingId } }, { supersededAt: { exists: false } }],
      },
      sort: 'sortOrder',
      limit: 30,
      overrideAccess: true,
    })
    submissionSource = {
      title: existing.title,
      description: existing.description ?? '',
      price: existing.price,
      condition: existing.condition,
      categoryId: getRelId(existing.category),
      serialNumber: existing.serialNumber ?? '',
      ownershipNotes: existing.ownershipNotes ?? '',
      photoIds: attached.docs.filter((f) => f.kind === 'LISTING_PHOTO').map((f) => f.id),
      evidenceFileIds: attached.docs.filter((f) => EVIDENCE_KIND_SET.has(f.kind)).map((f) => f.id),
    }
  }

  const parsed = submitListingFieldsSchema.parse(submissionSource)
  await assertSelectableActiveCategory(parsed.categoryId)

  const { photos, evidence } = await assertOwnedListingFiles({
    sellerId: authed.userId,
    listingId,
    photoIds: parsed.photoIds,
    evidenceFileIds: parsed.evidenceFileIds,
  })
  validateEvidenceNotesRule(evidence, parsed.ownershipNotes)

  const nowIso = new Date().toISOString()
  await withPayloadTransaction(payload, async (req) => {
    await payload.update({
      collection: 'listings',
      id: listingId,
      overrideAccess: true,
      req,
      data: {
        title: parsed.title,
        description: parsed.description,
        price: parsed.price,
        condition: parsed.condition,
        category: parsed.categoryId,
        serialNumber: parsed.serialNumber || null,
        ownershipNotes: parsed.ownershipNotes || null,
        status: 'PENDING',
        submittedAt: nowIso,
        aiVerification: null,
      },
    })

    await syncListingFiles({
      listingId,
      sellerId: authed.userId,
      photoIds: parsed.photoIds,
      evidenceFileIds: parsed.evidenceFileIds,
      req,
    })
  })

  // Autonomous AI Product Verification (runs after submission is durably persisted as PENDING).
  // In automated tests without an explicit mock hook, skip real Gemini calls so existing tests remain deterministic.
  const shouldRunAi = !options.skipAi && (Boolean(options.runProductAi) || process.env.NODE_ENV !== 'test')
  if (shouldRunAi) {
    let audit: AiVerificationAuditRecord
    try {
      const [categoryDoc, activeCatsRes, photoInputs, evidenceInputs] = await Promise.all([
        payload
          .findByID({ collection: 'categories', id: parsed.categoryId, overrideAccess: true })
          .catch(() => null),
        payload.find({
          collection: 'categories',
          where: { isActive: { equals: true } },
          limit: 50,
          overrideAccess: true,
        }),
        Promise.all(
          photos.slice(0, 3).map(async (f): Promise<ProductAiFileInput> => ({
            buffer: await readPrivateFileBytes(f.storageKey),
            mimeType: f.mimeType,
            kind: f.kind,
          })),
        ),
        Promise.all(
          evidence.slice(0, 2).map(async (f): Promise<ProductAiFileInput> => ({
            buffer: await readPrivateFileBytes(f.storageKey),
            mimeType: f.mimeType,
            kind: f.kind,
          })),
        ),
      ])

      const aiInput: RunProductAiVerificationInput = {
        listingId,
        title: parsed.title,
        description: parsed.description,
        pricePkr: parsed.price,
        condition: parsed.condition,
        categoryName: categoryDoc?.name ?? 'Unknown',
        availableCategories: activeCatsRes.docs.map((c) => c.name),
        serialNumber: parsed.serialNumber || undefined,
        ownershipNotes: parsed.ownershipNotes || undefined,
        productPhotos: photoInputs,
        evidenceFiles: evidenceInputs,
      }

      audit = options.runProductAi
        ? await options.runProductAi(aiInput)
        : await runAutonomousProductVerification(aiInput)
    } catch {
      audit = makeAiErrorAuditRecord({
        verificationType: 'PRODUCT',
        targetId: listingId,
        summary: 'AI product verification encountered a technical error; retry or admin review required.',
        reasons: ['Unexpected error reading listing assets or running AI verification; no decision fabricated.'],
      })
    }

    // Apply validated decision atomically with stale-state guard so a concurrent admin/seller change is never overwritten.
    await withPayloadTransaction(payload, async (req) => {
      const fresh = await payload
        .findByID({ collection: 'listings', id: listingId, depth: 0, overrideAccess: true, req })
        .catch(() => null)
      if (!fresh || fresh.status !== 'PENDING' || fresh.submittedAt !== nowIso) {
        return
      }

      const existingDecisions = (Array.isArray(fresh.decisions) ? fresh.decisions : []).map((d) => ({
        decision: d.decision,
        reason: d.reason,
        decidedBy: getRelId(d.decidedBy) ?? authed.userId,
        decidedAt: d.decidedAt,
      }))
      const decisionIso = new Date().toISOString()

      if (audit.decision === 'APPROVED' && audit.autoApplied) {
        const underReview = resolveListingTransition('PENDING', 'START_REVIEW', 'ADMIN')
        const approved = resolveListingTransition(underReview, 'APPROVE', 'ADMIN')
        await payload.update({
          collection: 'listings',
          id: listingId,
          overrideAccess: true,
          req,
          data: {
            status: approved,
            approvedAt: decisionIso,
            rejectionReason: null,
            infoRequestMessage: null,
            aiVerification: audit as unknown as Record<string, unknown>,
            decisions: [
              ...existingDecisions,
              {
                decision: 'APPROVED',
                reason: formatAiApprovalReason(audit),
                decidedBy: authed.userId,
                decidedAt: decisionIso,
              },
            ],
          },
        })
      } else if (audit.decision === 'REJECTED' && audit.autoApplied) {
        const underReview = resolveListingTransition('PENDING', 'START_REVIEW', 'ADMIN')
        const rejected = resolveListingTransition(underReview, 'REJECT', 'ADMIN')
        const reason = formatAiRejectionReason(audit)
        await payload.update({
          collection: 'listings',
          id: listingId,
          overrideAccess: true,
          req,
          data: {
            status: rejected,
            rejectionReason: reason,
            aiVerification: audit as unknown as Record<string, unknown>,
            decisions: [
              ...existingDecisions,
              {
                decision: 'REJECTED',
                reason,
                decidedBy: authed.userId,
                decidedAt: decisionIso,
              },
            ],
          },
        })
      } else {
        await payload.update({
          collection: 'listings',
          id: listingId,
          overrideAccess: true,
          req,
          data: {
            aiVerification: audit as unknown as Record<string, unknown>,
          },
        })
      }
    })
  }

  return getSellerListing(actor, listingId)
}

export async function withdrawListingToDraft(
  actor: Actor,
  listingId: number,
): Promise<SellerListingDto> {
  assertVerified(actor)
  const payload = await getPayloadClient()
  const existing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!existing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(existing.seller) ?? 0)

  const nextStatus = resolveListingTransition(existing.status, 'WITHDRAW', 'SELLER')

  await payload.update({
    collection: 'listings',
    id: listingId,
    overrideAccess: true,
    data: { status: nextStatus },
  })

  return getSellerListing(actor, listingId)
}

export async function deleteSellerListing(actor: Actor, listingId: number): Promise<void> {
  assertVerified(actor)
  const payload = await getPayloadClient()
  const existing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!existing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(existing.seller) ?? 0)

  if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
    throw new ConflictError('Only DRAFT or REJECTED listings can be deleted.')
  }

  await withPayloadTransaction(payload, async (req) => {
    const files = await payload.find({
      collection: 'stored-files',
      where: { listing: { equals: listingId } },
      limit: 50,
      overrideAccess: true,
      req,
    })
    for (const f of files.docs) {
      await payload.update({
        collection: 'stored-files',
        id: f.id,
        overrideAccess: true,
        req,
        data: { listing: null, supersededAt: new Date().toISOString() },
      })
    }
    await payload.delete({
      collection: 'listings',
      id: listingId,
      overrideAccess: true,
      req,
    })
  })
}

export async function updateApprovedListingNonMaterial(
  actor: Actor,
  listingId: number,
  rawInput: unknown,
): Promise<SellerListingDto> {
  assertVerified(actor)
  const input = updateApprovedNonMaterialSchema.parse(rawInput)
  if (
    input.price === undefined &&
    input.condition === undefined &&
    input.availability === undefined
  ) {
    throw new ValidationError('Provide at least one field to update.')
  }

  const payload = await getPayloadClient()
  const existing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!existing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(existing.seller) ?? 0)

  if (existing.status !== 'APPROVED') {
    throw new ConflictError('Non-material quick updates apply only to APPROVED listings.')
  }

  await payload.update({
    collection: 'listings',
    id: listingId,
    overrideAccess: true,
    data: {
      ...(input.price !== undefined ? { price: input.price } : {}),
      ...(input.condition !== undefined ? { condition: input.condition } : {}),
      ...(input.availability !== undefined ? { availability: input.availability } : {}),
    },
  })

  return getSellerListing(actor, listingId)
}

/**
 * Central public-visibility predicate: a listing is publicly visible only when
 * it is APPROVED, ACTIVE (not SOLD or REMOVED), and its seller's account is currently VERIFIED.
 */
export function isListingPubliclyVisible(
  listing: Pick<Listing, 'status' | 'availability'>,
  sellerAccountStatus?: User['accountStatus'] | null,
): boolean {
  return (
    listing.status === 'APPROVED' &&
    listing.availability === 'ACTIVE' &&
    sellerAccountStatus === 'VERIFIED'
  )
}

/**
 * Fetch APPROVED + ACTIVE listings whose sellers are currently VERIFIED.
 * Used as the single shared query helper for public visibility (categories, Phase 6 verification, Phase 7 storefront).
 */
export async function listPublicApprovedListingDocs(
  options: {
    categoryId?: number
    availability?: ListingAvailability
    limit?: number
  } = {},
): Promise<Listing[]> {
  const payload = await getPayloadClient()
  const targetAvailability = options.availability ?? 'ACTIVE'
  const approvedListings = await payload.find({
    collection: 'listings',
    where: {
      and: [
        { status: { equals: 'APPROVED' } },
        { availability: { equals: targetAvailability } },
        ...(options.categoryId ? [{ category: { equals: options.categoryId } }] : []),
      ],
    },
    limit: options.limit ?? 500,
    depth: 1,
    overrideAccess: true,
  })

  return approvedListings.docs.filter((doc) => {
    const sellerObj = typeof doc.seller === 'object' && doc.seller !== null ? doc.seller : null
    return isListingPubliclyVisible(doc, sellerObj?.accountStatus ?? null)
  })
}

export { assertOwnedListingFiles, assertSelectableActiveCategory, validateEvidenceNotesRule }
export { assertAdmin }
