import type { PayloadRequest } from 'payload'
import { fileKindSchema, type FileKind } from '@/lib/validation/verification'
import type { Listing, StoredFile, User } from '@/payload-types'
import { defaultRateLimitStore } from '../security/rate-limit'
import {
  deletePrivateFileBytes,
  processAndStorePrivateFile,
  readPrivateFileBytes,
} from '../storage/files'
import { assertAuthenticated, type Actor } from './actor'
import { NotFoundError, RateLimitError, ValidationError } from './errors'
import { getPayloadClient } from './payload-client'

export interface StoredFileDto {
  id: number
  kind: FileKind
  originalName: string
  mimeType: string
  sizeBytes: number
  createdAt: string
}

export function toStoredFileDto(doc: StoredFile): StoredFileDto {
  return {
    id: doc.id,
    kind: doc.kind,
    originalName: doc.originalNameSanitized,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    createdAt: doc.createdAt,
  }
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

/**
 * Single central file authorization function.
 * - Superseded files are strictly ADMIN-only (users cannot access old replaced files).
 * - CNIC, selfie, and ownership proofs are owner or ADMIN only.
 * - Listing photos are public when listing is APPROVED; otherwise owner or ADMIN.
 * - Avatars are public when owner is VERIFIED; otherwise owner or ADMIN.
 */
export function authorizeFileRead(
  actor: Actor,
  fileDoc: StoredFile,
  context: {
    listingStatus?: Listing['status'] | null
    listingSellerAccountStatus?: User['accountStatus'] | null
    ownerAccountStatus?: User['accountStatus'] | null
  } = {},
): boolean {
  const isAdmin = actor.kind === 'admin' && actor.accountStatus !== 'SUSPENDED'
  const ownerId = getRelId(fileDoc.owner)
  const isOwner =
    actor.kind !== 'anonymous' && actor.accountStatus !== 'SUSPENDED' && ownerId === actor.userId

  if (fileDoc.supersededAt) {
    return isAdmin
  }

  // Revision-staged files not yet promoted to an approved listing stay private to owner/admin.
  if (getRelId(fileDoc.revision) && !getRelId(fileDoc.listing)) {
    return isOwner || isAdmin
  }

  switch (fileDoc.kind) {
    case 'CNIC_FRONT':
    case 'CNIC_BACK':
    case 'SELFIE':
    case 'OWNERSHIP_INVOICE':
    case 'OWNERSHIP_WARRANTY':
    case 'OWNERSHIP_PHOTO':
    case 'OWNERSHIP_OTHER':
      return isOwner || isAdmin

    case 'LISTING_PHOTO': {
      const sellerStatus = context.listingSellerAccountStatus ?? context.ownerAccountStatus ?? null
      if (context.listingStatus === 'APPROVED' && sellerStatus === 'VERIFIED') return true
      return isOwner || isAdmin
    }

    case 'AVATAR':
      if (context.ownerAccountStatus === 'VERIFIED') return true
      return isOwner || isAdmin

    default:
      return false
  }
}

export async function uploadPrivateFile(
  actor: Actor,
  input: { kind: unknown; filename: string; buffer: Buffer },
): Promise<StoredFileDto> {
  const authed = assertAuthenticated(actor)
  const rate = await defaultRateLimitStore.consume(`file-upload:${authed.userId}`, {
    limit: 30,
    windowMs: 10 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const parsedKind = fileKindSchema.safeParse(input.kind)
  if (!parsedKind.success) {
    throw new ValidationError('Invalid file kind.')
  }

  const stored = await processAndStorePrivateFile({
    kind: parsedKind.data,
    originalFilename: input.filename,
    buffer: input.buffer,
  })

  const payload = await getPayloadClient()
  try {
    const created = await payload.create({
      collection: 'stored-files',
      overrideAccess: true,
      data: {
        owner: authed.userId,
        kind: parsedKind.data,
        storageKey: stored.storageKey,
        originalNameSanitized: stored.originalNameSanitized,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sortOrder: 0,
      },
    })
    return toStoredFileDto(created)
  } catch (err) {
    await deletePrivateFileBytes(stored.storageKey)
    throw err
  }
}

export async function getAuthorizedFileStreamPayload(
  actor: Actor,
  fileId: number,
): Promise<{
  buffer: Buffer
  mimeType: string
  filename: string
  isInline: boolean
}> {
  if (!Number.isInteger(fileId) || fileId <= 0) {
    throw new NotFoundError('File not found.')
  }

  const payload = await getPayloadClient()
  const fileDoc = await payload
    .findByID({
      collection: 'stored-files',
      id: fileId,
      depth: 1,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!fileDoc) {
    throw new NotFoundError('File not found.')
  }

  const ownerDoc = typeof fileDoc.owner === 'object' ? fileDoc.owner : null
  const listingDoc = typeof fileDoc.listing === 'object' ? fileDoc.listing : null

  let listingSellerAccountStatus: User['accountStatus'] | null = null
  if (listingDoc) {
    const sellerId = getRelId(listingDoc.seller)
    if (sellerId && ownerDoc && sellerId === ownerDoc.id) {
      listingSellerAccountStatus = ownerDoc.accountStatus
    } else if (sellerId) {
      const sellerDoc = await payload
        .findByID({ collection: 'users', id: sellerId, overrideAccess: true })
        .catch(() => null)
      listingSellerAccountStatus = sellerDoc?.accountStatus ?? null
    }
  }

  const allowed = authorizeFileRead(actor, fileDoc, {
    listingStatus: listingDoc?.status ?? null,
    listingSellerAccountStatus,
    ownerAccountStatus: ownerDoc?.accountStatus ?? null,
  })

  // Return 404 rather than 403 so private file existence is never disclosed.
  if (!allowed) {
    throw new NotFoundError('File not found.')
  }

  const buffer = await readPrivateFileBytes(fileDoc.storageKey).catch(() => null)
  if (!buffer) {
    throw new NotFoundError('File not found.')
  }

  return {
    buffer,
    mimeType: fileDoc.mimeType,
    filename: fileDoc.originalNameSanitized,
    isInline: fileDoc.mimeType !== 'application/pdf',
  }
}

/**
 * Mark a user's active file(s) of a given kind as superseded (e.g., during replacement/resubmission).
 * Admins retain read access for historical application review; users lose access on GET /api/files/[id].
 */
export async function markFilesSuperseded(
  fileIds: number[],
  req?: PayloadRequest,
): Promise<void> {
  if (fileIds.length === 0) return
  const payload = await getPayloadClient()
  const nowIso = new Date().toISOString()
  for (const id of fileIds) {
    await payload
      .update({
        collection: 'stored-files',
        id,
        overrideAccess: true,
        req,
        data: { supersededAt: nowIso },
      })
      .catch(() => undefined)
  }
}

/**
 * Simple cleanup helper for unattached orphaned uploads older than `olderThanMs`.
 */
export async function cleanupOrphanedFiles(
  olderThanMs = 24 * 60 * 60 * 1000,
): Promise<number> {
  const payload = await getPayloadClient()
  const cutoffIso = new Date(Date.now() - olderThanMs).toISOString()
  let deleted = 0

  const orphans = await payload.find({
    collection: 'stored-files',
    where: {
      and: [
        { createdAt: { less_than: cutoffIso } },
        { application: { exists: false } },
        { listing: { exists: false } },
        { revision: { exists: false } },
        { kind: { not_equals: 'AVATAR' } },
      ],
    },
    limit: 100,
    overrideAccess: true,
  })

  for (const file of orphans.docs) {
    await deletePrivateFileBytes(file.storageKey)
    await payload.delete({
      collection: 'stored-files',
      id: file.id,
      overrideAccess: true,
    })
    deleted += 1
  }

  return deleted
}
