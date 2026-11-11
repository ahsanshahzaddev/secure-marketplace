import { EVIDENCE_FILE_KINDS, upsertRevisionSchema } from '@/lib/validation/listings'
import type { ListingRevision } from '@/payload-types'
import { assertAdmin, assertOwner, assertVerified, type Actor } from './actor'
import { ConflictError, NotFoundError, ValidationError } from './errors'
import { markFilesSuperseded } from './files'
import {
  assertOwnedListingFiles,
  assertSelectableActiveCategory,
  getRelId,
  getSellerListing,
  validateEvidenceNotesRule,
  type SellerListingDto,
} from './listings'
import { getPayloadClient, withPayloadTransaction } from './payload-client'

const EVIDENCE_KIND_SET = new Set<string>(EVIDENCE_FILE_KINDS)

/**
 * Create or update the single open PENDING revision for an APPROVED listing.
 * Live listing remains unchanged and visible while changes wait for admin review.
 */
export async function upsertListingRevision(
  actor: Actor,
  listingId: number,
  rawInput: unknown,
): Promise<SellerListingDto> {
  const authed = assertVerified(actor)
  const input = upsertRevisionSchema.parse(rawInput)
  const payload = await getPayloadClient()

  const listing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!listing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(listing.seller) ?? 0)

  if (listing.status !== 'APPROVED') {
    throw new ConflictError('Revisions can only be created for APPROVED listings.')
  }

  await assertSelectableActiveCategory(input.categoryId)

  const existingOpen = await payload.find({
    collection: 'listing-revisions',
    where: {
      and: [
        { listing: { equals: listingId } },
        { status: { in: ['PENDING', 'UNDER_REVIEW'] } },
      ],
    },
    limit: 5,
    overrideAccess: true,
  })

  const openRev = existingOpen.docs[0]
  if (openRev && openRev.status === 'UNDER_REVIEW') {
    throw new ConflictError('An active revision is currently under admin review and cannot be edited.')
  }

  const { evidence } = await assertOwnedListingFiles({
    sellerId: authed.userId,
    revisionId: openRev?.id,
    allowAttachedToLiveListingId: listingId,
    photoIds: input.photoIds,
    evidenceFileIds: input.evidenceFileIds,
  })
  validateEvidenceNotesRule(evidence, input.ownershipNotes)

  const uniquePhotoIds = Array.from(new Set(input.photoIds))
  const uniqueEvidenceIds = Array.from(new Set(input.evidenceFileIds))

  await withPayloadTransaction(payload, async (req) => {
    let revisionId: number
    if (openRev) {
      await payload.update({
        collection: 'listing-revisions',
        id: openRev.id,
        overrideAccess: true,
        req,
        data: {
          title: input.title,
          description: input.description,
          category: input.categoryId,
          serialNumber: input.serialNumber || null,
          ownershipNotes: input.ownershipNotes || null,
          proposedPhotoIds: uniquePhotoIds,
          proposedEvidenceIds: uniqueEvidenceIds,
          reason: null,
        },
      })
      revisionId = openRev.id
    } else {
      const created = await payload.create({
        collection: 'listing-revisions',
        overrideAccess: true,
        req,
        data: {
          listing: listingId,
          title: input.title,
          description: input.description,
          category: input.categoryId,
          serialNumber: input.serialNumber || null,
          ownershipNotes: input.ownershipNotes || null,
          status: 'PENDING',
          proposedPhotoIds: uniquePhotoIds,
          proposedEvidenceIds: uniqueEvidenceIds,
        },
      })
      revisionId = created.id
    }

    // Attach newly uploaded files (not already on live listing) strictly to the revision,
    // keeping listing=null so they stay private until applyRevision() runs.
    const previouslyStaged = await payload.find({
      collection: 'stored-files',
      where: {
        and: [{ revision: { equals: revisionId } }, { supersededAt: { exists: false } }],
      },
      limit: 50,
      overrideAccess: true,
      req,
    })

    const desiredSet = new Set([...uniquePhotoIds, ...uniqueEvidenceIds])
    for (const fileId of desiredSet) {
      const fileDoc = await payload.findByID({
        collection: 'stored-files',
        id: fileId,
        overrideAccess: true,
        req,
      })
      if (!getRelId(fileDoc.listing)) {
        await payload.update({
          collection: 'stored-files',
          id: fileId,
          overrideAccess: true,
          req,
          data: { revision: revisionId },
        })
      }
    }

    const removedStaged = previouslyStaged.docs
      .filter((f) => !desiredSet.has(f.id) && !getRelId(f.listing))
      .map((f) => f.id)
    if (removedStaged.length > 0) {
      await markFilesSuperseded(removedStaged, req)
    }
  })

  return getSellerListing(actor, listingId)
}

export async function withdrawListingRevision(
  actor: Actor,
  listingId: number,
  revisionId: number,
): Promise<SellerListingDto> {
  assertVerified(actor)
  const payload = await getPayloadClient()

  const listing = await payload
    .findByID({ collection: 'listings', id: listingId, overrideAccess: true })
    .catch(() => null)
  if (!listing) throw new NotFoundError('Listing not found.')
  assertOwner(actor, getRelId(listing.seller) ?? 0)

  const rev = await payload
    .findByID({ collection: 'listing-revisions', id: revisionId, overrideAccess: true })
    .catch(() => null)
  if (!rev || getRelId(rev.listing) !== listingId) {
    throw new NotFoundError('Listing revision not found.')
  }
  if (rev.status !== 'PENDING' && rev.status !== 'UNDER_REVIEW') {
    throw new ConflictError('Only open revisions can be withdrawn.')
  }

  await withPayloadTransaction(payload, async (req) => {
    await payload.update({
      collection: 'listing-revisions',
      id: revisionId,
      overrideAccess: true,
      req,
      data: { status: 'WITHDRAWN' },
    })

    const staged = await payload.find({
      collection: 'stored-files',
      where: {
        and: [{ revision: { equals: revisionId } }, { supersededAt: { exists: false } }],
      },
      limit: 50,
      overrideAccess: true,
      req,
    })
    const toSupersede = staged.docs.filter((f) => !getRelId(f.listing)).map((f) => f.id)
    await markFilesSuperseded(toSupersede, req)
  })

  return getSellerListing(actor, listingId)
}

/**
 * Move a PENDING revision into UNDER_REVIEW with optional stale-state check.
 */
export async function startRevisionReview(
  actor: Actor,
  revisionId: number,
  options: { expectedStatus?: ListingRevision['status'] } = {},
): Promise<void> {
  const admin = assertAdmin(actor)
  const payload = await getPayloadClient()

  await withPayloadTransaction(payload, async (req) => {
    const rev = await payload
      .findByID({ collection: 'listing-revisions', id: revisionId, overrideAccess: true, req })
      .catch(() => null)
    if (!rev) throw new NotFoundError('Listing revision not found.')
    if (options.expectedStatus && rev.status !== options.expectedStatus) {
      throw new ConflictError(
        `Revision status changed concurrently (expected ${options.expectedStatus}, found ${rev.status}). Refresh and try again.`,
      )
    }
    if (rev.status !== 'PENDING') {
      throw new ConflictError(`Cannot start review when revision status is ${rev.status}.`)
    }

    const existingDecisions = (Array.isArray(rev.decisions) ? rev.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))

    await payload.update({
      collection: 'listing-revisions',
      id: rev.id,
      overrideAccess: true,
      req,
      data: {
        status: 'UNDER_REVIEW',
        decisions: [
          ...existingDecisions,
          {
            decision: 'UNDER_REVIEW',
            reason: 'Started administrator review.',
            decidedBy: admin.userId,
            decidedAt: new Date().toISOString(),
          },
        ],
      },
    })
  })
}

/**
 * Request additional information for an UNDER_REVIEW revision.
 * Returns the revision to PENDING so the seller can update and resubmit while the live listing remains untouched.
 */
export async function requestRevisionMoreInfo(
  actor: Actor,
  revisionId: number,
  message: string,
  options: { expectedStatus?: ListingRevision['status'] } = {},
): Promise<void> {
  const admin = assertAdmin(actor)
  const trimmed = message.trim()
  if (trimmed.length < 5) {
    throw new ValidationError('Explain what additional information is needed (at least 5 characters).')
  }
  const payload = await getPayloadClient()

  await withPayloadTransaction(payload, async (req) => {
    const rev = await payload
      .findByID({ collection: 'listing-revisions', id: revisionId, overrideAccess: true, req })
      .catch(() => null)
    if (!rev) throw new NotFoundError('Listing revision not found.')
    if (options.expectedStatus && rev.status !== options.expectedStatus) {
      throw new ConflictError(
        `Revision status changed concurrently (expected ${options.expectedStatus}, found ${rev.status}). Refresh and try again.`,
      )
    }
    if (rev.status !== 'UNDER_REVIEW') {
      throw new ConflictError(`Cannot request more info when revision status is ${rev.status}.`)
    }

    const existingDecisions = (Array.isArray(rev.decisions) ? rev.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))

    await payload.update({
      collection: 'listing-revisions',
      id: rev.id,
      overrideAccess: true,
      req,
      data: {
        status: 'PENDING',
        reason: trimmed,
        decisions: [
          ...existingDecisions,
          {
            decision: 'MORE_INFO_REQUIRED',
            reason: trimmed,
            decidedBy: admin.userId,
            decidedAt: new Date().toISOString(),
          },
        ],
      },
    })
  })
}

/**
 * Atomically apply an open listing revision onto its parent APPROVED listing,
 * promoting revision-staged files and superseding removed files.
 */
export async function applyRevision(
  actor: Actor,
  revisionId: number,
  reason = 'Revision approved by administrator.',
  options: { expectedStatus?: ListingRevision['status']; requireUnderReview?: boolean } = {},
): Promise<SellerListingDto> {
  const admin = assertAdmin(actor)
  const payload = await getPayloadClient()

  const parentListingId = await withPayloadTransaction(payload, async (req) => {
    const rev = await payload
      .findByID({ collection: 'listing-revisions', id: revisionId, overrideAccess: true, req })
      .catch(() => null)
    if (!rev) {
      throw new NotFoundError('Listing revision not found.')
    }
    if (options.expectedStatus && rev.status !== options.expectedStatus) {
      throw new ConflictError(
        `Revision status changed concurrently (expected ${options.expectedStatus}, found ${rev.status}). Refresh and try again.`,
      )
    }
    if (options.requireUnderReview && rev.status !== 'UNDER_REVIEW') {
      throw new ConflictError('Start review before approving this revision.')
    }
    if (rev.status !== 'PENDING' && rev.status !== 'UNDER_REVIEW') {
      throw new ConflictError('Only PENDING or UNDER_REVIEW revisions can be applied.')
    }

    const listingId = getRelId(rev.listing)
    if (!listingId) {
      throw new NotFoundError('Parent listing not found.')
    }
    const listing = await payload
      .findByID({ collection: 'listings', id: listingId, overrideAccess: true, req })
      .catch(() => null)
    if (!listing || listing.status !== 'APPROVED') {
      throw new ConflictError('Parent listing must remain APPROVED to apply a revision.')
    }

    const categoryId = getRelId(rev.category)
    if (!categoryId) {
      throw new ValidationError('Revision category is missing.')
    }

    // Apply proposed material fields to live listing
    await payload.update({
      collection: 'listings',
      id: listing.id,
      overrideAccess: true,
      req,
      data: {
        title: rev.title,
        description: rev.description,
        category: categoryId,
        serialNumber: rev.serialNumber ?? null,
        ownershipNotes: rev.ownershipNotes ?? null,
      },
    })

    const [currentLiveFiles, stagedFiles] = await Promise.all([
      payload.find({
        collection: 'stored-files',
        where: {
          and: [{ listing: { equals: listing.id } }, { supersededAt: { exists: false } }],
        },
        limit: 50,
        overrideAccess: true,
        req,
      }),
      payload.find({
        collection: 'stored-files',
        where: {
          and: [{ revision: { equals: rev.id } }, { supersededAt: { exists: false } }],
        },
        limit: 50,
        overrideAccess: true,
        req,
      }),
    ])

    const proposedPhotoIds = Array.isArray(rev.proposedPhotoIds)
      ? (rev.proposedPhotoIds as number[])
      : stagedFiles.docs.filter((f) => f.kind === 'LISTING_PHOTO').map((f) => f.id)
    const proposedEvidenceIds = Array.isArray(rev.proposedEvidenceIds)
      ? (rev.proposedEvidenceIds as number[])
      : stagedFiles.docs.filter((f) => EVIDENCE_KIND_SET.has(f.kind)).map((f) => f.id)

    for (let i = 0; i < proposedPhotoIds.length; i++) {
      await payload.update({
        collection: 'stored-files',
        id: proposedPhotoIds[i]!,
        overrideAccess: true,
        req,
        data: { listing: listing.id, revision: null, sortOrder: i },
      })
    }

    for (let i = 0; i < proposedEvidenceIds.length; i++) {
      await payload.update({
        collection: 'stored-files',
        id: proposedEvidenceIds[i]!,
        overrideAccess: true,
        req,
        data: { listing: listing.id, revision: null, sortOrder: i },
      })
    }

    const desiredAll = new Set([...proposedPhotoIds, ...proposedEvidenceIds])
    const supersededLive = currentLiveFiles.docs
      .filter((f) => !desiredAll.has(f.id))
      .map((f) => f.id)
    if (supersededLive.length > 0) {
      await markFilesSuperseded(supersededLive, req)
    }

    const existingDecisions = (Array.isArray(rev.decisions) ? rev.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))

    await payload.update({
      collection: 'listing-revisions',
      id: rev.id,
      overrideAccess: true,
      req,
      data: {
        status: 'APPROVED',
        reason,
        decisions: [
          ...existingDecisions,
          {
            decision: 'APPROVED',
            reason,
            decidedBy: admin.userId,
            decidedAt: new Date().toISOString(),
          },
        ],
      },
    })

    return listing.id
  })

  const payload2 = await getPayloadClient()
  const updatedListing = await payload2.findByID({
    collection: 'listings',
    id: parentListingId,
    depth: 1,
    overrideAccess: true,
  })
  // Build DTO without owner restriction since admin executed applyRevision
  const sellerId = getRelId(updatedListing.seller) ?? 0
  return getSellerListing(
    {
      kind: 'user',
      userId: sellerId,
      role: 'USER',
      accountStatus: 'VERIFIED',
      email: '',
      displayName: '',
    },
    updatedListing.id,
  )
}

export async function rejectRevision(
  actor: Actor,
  revisionId: number,
  reason: string,
  options: { expectedStatus?: ListingRevision['status']; requireUnderReview?: boolean } = {},
): Promise<void> {
  const admin = assertAdmin(actor)
  if (reason.trim().length < 5) {
    throw new ValidationError('Provide a rejection reason (at least 5 characters).')
  }
  const payload = await getPayloadClient()

  await withPayloadTransaction(payload, async (req) => {
    const rev = await payload
      .findByID({ collection: 'listing-revisions', id: revisionId, overrideAccess: true, req })
      .catch(() => null)
    if (!rev) throw new NotFoundError('Listing revision not found.')
    if (options.expectedStatus && rev.status !== options.expectedStatus) {
      throw new ConflictError(
        `Revision status changed concurrently (expected ${options.expectedStatus}, found ${rev.status}). Refresh and try again.`,
      )
    }
    if (options.requireUnderReview && rev.status !== 'UNDER_REVIEW') {
      throw new ConflictError('Start review before rejecting this revision.')
    }
    if (rev.status !== 'PENDING' && rev.status !== 'UNDER_REVIEW') {
      throw new ConflictError('Only open revisions can be rejected.')
    }

    const existingDecisions = (Array.isArray(rev.decisions) ? rev.decisions : []).map((d) => ({
      decision: d.decision,
      reason: d.reason,
      decidedBy: getRelId(d.decidedBy) ?? admin.userId,
      decidedAt: d.decidedAt,
    }))

    await payload.update({
      collection: 'listing-revisions',
      id: rev.id,
      overrideAccess: true,
      req,
      data: {
        status: 'REJECTED',
        reason: reason.trim(),
        decisions: [
          ...existingDecisions,
          {
            decision: 'REJECTED',
            reason: reason.trim(),
            decidedBy: admin.userId,
            decidedAt: new Date().toISOString(),
          },
        ],
      },
    })

    const staged = await payload.find({
      collection: 'stored-files',
      where: {
        and: [{ revision: { equals: rev.id } }, { supersededAt: { exists: false } }],
      },
      limit: 50,
      overrideAccess: true,
      req,
    })
    const toSupersede = staged.docs.filter((f) => !getRelId(f.listing)).map((f) => f.id)
    await markFilesSuperseded(toSupersede, req)
  })
}
