import type { Where } from 'payload'
import {
  adminReportsQuerySchema,
  adminReviewReportActionSchema,
  submitReportSchema,
  type ReportReason,
  type ReportStatus,
  type ReportTargetType,
} from '@/lib/validation/reports'
import type { Conversation, Listing, Message, Report, User } from '@/payload-types'
import { defaultRateLimitStore } from '../security/rate-limit'
import { assertAdmin, assertVerified, type Actor } from './actor'
import { suspendUser } from './admin'
import { removeListingByAdmin } from './admin-products'
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from './errors'
import { isListingPubliclyVisible } from './listings'
import { getPayloadClient, withPayloadTransaction } from './payload-client'
import { makeListingSlugId } from './public-listings'

export interface OwnReportItemDto {
  id: number
  targetType: ReportTargetType
  targetLabel: string
  targetHref: string | null
  reason: ReportReason
  details: string
  status: ReportStatus
  resolutionNote: string | null
  createdAt: string
  resolvedAt: string | null
}

export interface AdminReportListItemDto {
  id: number
  targetType: ReportTargetType
  targetSummary: string
  reporterId: number
  reporterName: string
  reporterEmail: string
  reason: ReportReason
  status: ReportStatus
  createdAt: string
  resolvedAt: string | null
}

export interface AdminReportListResultDto {
  items: AdminReportListItemDto[]
  page: number
  limit: number
  totalDocs: number
  totalPages: number
  counts: {
    all: number
    OPEN: number
    REVIEWING: number
    RESOLVED: number
    DISMISSED: number
  }
}

export interface AdminReportConversationMessageDto {
  id: number
  senderId: number
  senderName: string
  senderRole: 'BUYER' | 'SELLER'
  body: string
  createdAt: string
}

export interface AdminReportDetailDto {
  id: number
  targetType: ReportTargetType
  reason: ReportReason
  details: string
  status: ReportStatus
  resolutionNote: string | null
  createdAt: string
  resolvedAt: string | null
  resolvedByName: string | null
  reporter: {
    id: number
    displayName: string
    email: string
    accountStatus: User['accountStatus']
    adminHref: string
  }
  targetListing: {
    id: number
    title: string
    pricePkr: number
    status: Listing['status']
    availability: Listing['availability']
    sellerId: number
    sellerName: string
    adminHref: string
  } | null
  targetUser: {
    id: number
    displayName: string
    fullName: string
    email: string
    accountStatus: User['accountStatus']
    role: User['role']
    adminHref: string
  } | null
  targetConversation: {
    id: number
    listingId: number
    listingTitle: string
    listingStatus: Listing['status']
    listingAvailability: Listing['availability']
    listingAdminHref: string
    buyerId: number
    buyerName: string
    buyerEmail: string
    buyerAccountStatus: User['accountStatus']
    buyerAdminHref: string
    sellerId: number
    sellerName: string
    sellerEmail: string
    sellerAccountStatus: User['accountStatus']
    sellerAdminHref: string
    messages: AdminReportConversationMessageDto[]
  } | null
  suspendableTargetUser: {
    id: number
    displayName: string
    accountStatus: User['accountStatus']
  } | null
  removableTargetListing: {
    id: number
    title: string
    status: Listing['status']
  } | null
  relatedReports: Array<{
    id: number
    reason: ReportReason
    status: ReportStatus
    reporterName: string
    createdAt: string
  }>
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

function buildActiveReportKey(
  reporterId: number,
  targetType: ReportTargetType,
  targetId: number,
): string {
  return `${reporterId}:${targetType}:${targetId}`
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const errObj = error as {
    message?: unknown
    cause?: unknown
    data?: { errors?: Array<{ message?: unknown }> }
  }
  const msg = `${String(errObj.message ?? '')} ${String(errObj.cause ?? '')}`
  if (/UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE|SQLITE_CONSTRAINT|Value must be unique/i.test(msg)) {
    return true
  }
  const nested = errObj.data?.errors
  if (Array.isArray(nested)) {
    return nested.some((item) => /Value must be unique|unique/i.test(String(item?.message ?? '')))
  }
  return false
}

async function enforceReportSubmitRateLimit(userId: number): Promise<void> {
  const result = await defaultRateLimitStore.consume(`reports:submit:${userId}`, {
    limit: 10,
    windowMs: 60 * 60 * 1000,
  })
  if (!result.allowed) {
    throw new RateLimitError(
      result.retryAfterSeconds,
      'You have submitted too many reports recently. Please wait before trying again.',
    )
  }
}

async function enforceAdminReportRateLimit(adminId: number): Promise<void> {
  const result = await defaultRateLimitStore.consume(`admin:reports:${adminId}`, {
    limit: 60,
    windowMs: 10 * 60 * 1000,
  })
  if (!result.allowed) {
    throw new RateLimitError(
      result.retryAfterSeconds,
      'Too many report moderation actions in a short window. Please wait a moment.',
    )
  }
}

export async function submitReport(actor: Actor, rawInput: unknown): Promise<OwnReportItemDto> {
  const user = assertVerified(actor)
  await enforceReportSubmitRateLimit(user.userId)

  const input = submitReportSchema.parse(rawInput)
  const payload = await getPayloadClient()

  let targetListing: Listing | null = null
  let targetUser: User | null = null
  let targetConversation: Conversation | null = null
  let targetLabel = ''
  let targetHref: string | null = null

  if (input.targetType === 'LISTING') {
    targetListing = await payload
      .findByID({
        collection: 'listings',
        id: input.targetId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    if (
      !targetListing ||
      (targetListing.status !== 'APPROVED' && targetListing.status !== 'REMOVED')
    ) {
      throw new NotFoundError('Listing not found.')
    }

    const sellerId = getRelId(targetListing.seller)
    if (sellerId === user.userId) {
      throw new ForbiddenError('You cannot report your own listing.')
    }

    targetLabel = `Listing: ${targetListing.title}`
    targetHref = isListingPubliclyVisible(targetListing)
      ? `/listings/${makeListingSlugId(targetListing.id, targetListing.title)}`
      : null
  } else if (input.targetType === 'USER') {
    if (input.targetId === user.userId) {
      throw new ForbiddenError('You cannot report your own account.')
    }

    targetUser = await payload
      .findByID({
        collection: 'users',
        id: input.targetId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    if (!targetUser || targetUser.role === 'ADMIN') {
      throw new NotFoundError('User not found.')
    }

    targetLabel = `User: ${targetUser.displayName?.trim() || targetUser.fullName}`
    targetHref = targetUser.accountStatus === 'VERIFIED' ? `/u/${targetUser.id}` : null
  } else {
    targetConversation = await payload
      .findByID({
        collection: 'conversations',
        id: input.targetId,
        depth: 1,
        overrideAccess: true,
      })
      .catch(() => null)

    if (!targetConversation) {
      throw new NotFoundError('Conversation not found.')
    }

    const buyerId = getRelId(targetConversation.buyer)
    const sellerId = getRelId(targetConversation.seller)
    if (user.userId !== buyerId && user.userId !== sellerId) {
      throw new NotFoundError('Conversation not found.')
    }

    const convListing =
      typeof targetConversation.listing === 'object' && targetConversation.listing !== null
        ? (targetConversation.listing as Listing)
        : null
    targetLabel = convListing
      ? `Conversation about ${convListing.title}`
      : `Conversation #${targetConversation.id}`
    targetHref = `/dashboard/messages?c=${targetConversation.id}`
  }

  const activeUniqueKey = buildActiveReportKey(user.userId, input.targetType, input.targetId)

  const existing = await payload.find({
    collection: 'reports',
    where: {
      and: [
        { activeUniqueKey: { equals: activeUniqueKey } },
        { status: { in: ['OPEN', 'REVIEWING'] } },
      ],
    },
    limit: 1,
    overrideAccess: true,
  })

  if (existing.docs.length > 0) {
    throw new ConflictError(
      'You already have an open report for this target. Our moderation team will review it.',
    )
  }

  let created: Report
  try {
    created = await withPayloadTransaction(payload, async (req) => {
      return payload.create({
        collection: 'reports',
        overrideAccess: true,
        req,
        data: {
          reporter: user.userId,
          targetType: input.targetType,
          targetListing: input.targetType === 'LISTING' ? input.targetId : null,
          targetUser: input.targetType === 'USER' ? input.targetId : null,
          targetConversation: input.targetType === 'CONVERSATION' ? input.targetId : null,
          reason: input.reason,
          details: input.details,
          status: 'OPEN',
          activeUniqueKey,
        },
      })
    })
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ConflictError(
        'You already have an open report for this target. Our moderation team will review it.',
      )
    }
    throw error
  }

  return {
    id: created.id,
    targetType: created.targetType as ReportTargetType,
    targetLabel,
    targetHref,
    reason: created.reason as ReportReason,
    details: created.details,
    status: created.status as ReportStatus,
    resolutionNote: created.resolutionNote ?? null,
    createdAt: created.createdAt,
    resolvedAt: created.resolvedAt ?? null,
  }
}

export async function listOwnReports(actor: Actor): Promise<OwnReportItemDto[]> {
  const user = assertVerified(actor)
  const payload = await getPayloadClient()

  const result = await payload.find({
    collection: 'reports',
    where: {
      reporter: { equals: user.userId },
    },
    sort: '-createdAt',
    limit: 100,
    depth: 2,
    overrideAccess: true,
  })

  return result.docs.map((report) => {
    const targetType = report.targetType as ReportTargetType
    let targetLabel = `Report #${report.id}`
    let targetHref: string | null = null

    if (targetType === 'LISTING') {
      const listing =
        typeof report.targetListing === 'object' && report.targetListing !== null
          ? (report.targetListing as Listing)
          : null
      if (listing) {
        targetLabel = `Listing: ${listing.title}`
        targetHref = isListingPubliclyVisible(listing)
          ? `/listings/${makeListingSlugId(listing.id, listing.title)}`
          : null
      } else {
        targetLabel = 'Listing (unavailable)'
      }
    } else if (targetType === 'USER') {
      const targetUser =
        typeof report.targetUser === 'object' && report.targetUser !== null
          ? (report.targetUser as User)
          : null
      if (targetUser) {
        targetLabel = `User: ${targetUser.displayName?.trim() || targetUser.fullName}`
        targetHref = targetUser.accountStatus === 'VERIFIED' ? `/u/${targetUser.id}` : null
      } else {
        targetLabel = 'User account'
      }
    } else {
      const conv =
        typeof report.targetConversation === 'object' && report.targetConversation !== null
          ? (report.targetConversation as Conversation)
          : null
      if (conv) {
        const convListing =
          typeof conv.listing === 'object' && conv.listing !== null
            ? (conv.listing as Listing)
            : null
        targetLabel = convListing
          ? `Conversation about ${convListing.title}`
          : `Conversation #${conv.id}`
        targetHref = `/dashboard/messages?c=${conv.id}`
      } else {
        targetLabel = 'Conversation'
      }
    }

    return {
      id: report.id,
      targetType,
      targetLabel,
      targetHref,
      reason: report.reason as ReportReason,
      details: report.details,
      status: report.status as ReportStatus,
      // Keep reporter visibility strictly generic (report status + general resolutionNote; no moderator identity or target account status)
      resolutionNote: report.resolutionNote ?? null,
      createdAt: report.createdAt,
      resolvedAt: report.resolvedAt ?? null,
    }
  })
}

export async function getAdminOpenReportsCount(actor: Actor): Promise<number> {
  assertAdmin(actor)
  const payload = await getPayloadClient()
  const res = await payload.count({
    collection: 'reports',
    where: {
      status: { equals: 'OPEN' },
    },
    overrideAccess: true,
  })
  return res.totalDocs
}

function summarizeReportTarget(report: Report): string {
  if (report.targetType === 'LISTING') {
    const listing =
      typeof report.targetListing === 'object' && report.targetListing !== null
        ? (report.targetListing as Listing)
        : null
    return listing ? listing.title : `Listing #${getRelId(report.targetListing) ?? '?'}`
  }
  if (report.targetType === 'USER') {
    const user =
      typeof report.targetUser === 'object' && report.targetUser !== null
        ? (report.targetUser as User)
        : null
    return user
      ? `${user.displayName?.trim() || user.fullName} (${user.email})`
      : `User #${getRelId(report.targetUser) ?? '?'}`
  }
  const conv =
    typeof report.targetConversation === 'object' && report.targetConversation !== null
      ? (report.targetConversation as Conversation)
      : null
  if (!conv) return `Conversation #${getRelId(report.targetConversation) ?? '?'}`
  const convListing =
    typeof conv.listing === 'object' && conv.listing !== null ? (conv.listing as Listing) : null
  const buyer = typeof conv.buyer === 'object' && conv.buyer !== null ? (conv.buyer as User) : null
  const seller =
    typeof conv.seller === 'object' && conv.seller !== null ? (conv.seller as User) : null
  return `${convListing?.title ?? `Conversation #${conv.id}`} (${buyer?.displayName ?? 'Buyer'} ↔ ${seller?.displayName ?? 'Seller'})`
}

const REPORT_STATUS_SORT_PRIORITY: Record<ReportStatus, number> = {
  OPEN: 0,
  REVIEWING: 1,
  RESOLVED: 2,
  DISMISSED: 3,
}

export async function listAdminReports(
  actor: Actor,
  rawQuery: unknown,
): Promise<AdminReportListResultDto> {
  assertAdmin(actor)
  const query = adminReportsQuerySchema.parse(rawQuery ?? {})
  const payload = await getPayloadClient()

  const [allCount, openCount, reviewingCount, resolvedCount, dismissedCount, allMatching] =
    await Promise.all([
      payload.count({ collection: 'reports', overrideAccess: true }),
      payload.count({
        collection: 'reports',
        where: { status: { equals: 'OPEN' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'reports',
        where: { status: { equals: 'REVIEWING' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'reports',
        where: { status: { equals: 'RESOLVED' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'reports',
        where: { status: { equals: 'DISMISSED' } },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'reports',
        where: {
          and: [
            ...(query.status ? [{ status: { equals: query.status } }] : []),
            ...(query.targetType ? [{ targetType: { equals: query.targetType } }] : []),
            ...(query.reason ? [{ reason: { equals: query.reason } }] : []),
          ],
        },
        sort: 'createdAt',
        limit: 500,
        depth: 2,
        overrideAccess: true,
      }),
    ])

  const searchLower = query.q?.toLowerCase() ?? ''

  const mapped = allMatching.docs.filter((report) => {
    if (!searchLower) return true
    const reporter =
      typeof report.reporter === 'object' && report.reporter !== null
        ? (report.reporter as User)
        : null
    const summary = summarizeReportTarget(report)
    const haystack = [
      String(report.id),
      summary,
      report.details,
      report.resolutionNote ?? '',
      reporter?.fullName ?? '',
      reporter?.displayName ?? '',
      reporter?.email ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(searchLower)
  })

  // Oldest open reports first; reviewing next (oldest first); closed reports newest first.
  mapped.sort((a, b) => {
    const statusA = a.status as ReportStatus
    const statusB = b.status as ReportStatus
    const prioDiff = REPORT_STATUS_SORT_PRIORITY[statusA] - REPORT_STATUS_SORT_PRIORITY[statusB]
    if (prioDiff !== 0) return prioDiff
    const timeA = new Date(a.createdAt).getTime()
    const timeB = new Date(b.createdAt).getTime()
    if (statusA === 'RESOLVED' || statusA === 'DISMISSED') {
      return timeB - timeA || b.id - a.id
    }
    return timeA - timeB || a.id - b.id
  })

  const totalDocs = mapped.length
  const totalPages = Math.max(1, Math.ceil(totalDocs / query.limit))
  const safePage = Math.min(query.page, totalPages)
  const start = (safePage - 1) * query.limit
  const pagedDocs = mapped.slice(start, start + query.limit)

  return {
    items: pagedDocs.map((report) => {
      const reporter =
        typeof report.reporter === 'object' && report.reporter !== null
          ? (report.reporter as User)
          : null
      return {
        id: report.id,
        targetType: report.targetType as ReportTargetType,
        targetSummary: summarizeReportTarget(report),
        reporterId: reporter?.id ?? getRelId(report.reporter) ?? 0,
        reporterName: reporter?.displayName?.trim() || reporter?.fullName || 'Unknown user',
        reporterEmail: reporter?.email ?? '',
        reason: report.reason as ReportReason,
        status: report.status as ReportStatus,
        createdAt: report.createdAt,
        resolvedAt: report.resolvedAt ?? null,
      }
    }),
    page: safePage,
    limit: query.limit,
    totalDocs,
    totalPages,
    counts: {
      all: allCount.totalDocs,
      OPEN: openCount.totalDocs,
      REVIEWING: reviewingCount.totalDocs,
      RESOLVED: resolvedCount.totalDocs,
      DISMISSED: dismissedCount.totalDocs,
    },
  }
}

export async function getAdminReportDetail(
  actor: Actor,
  reportId: number,
): Promise<AdminReportDetailDto> {
  assertAdmin(actor)
  if (!Number.isInteger(reportId) || reportId <= 0) {
    throw new NotFoundError('Report not found.')
  }

  const payload = await getPayloadClient()
  const report = await payload
    .findByID({
      collection: 'reports',
      id: reportId,
      depth: 2,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!report) {
    throw new NotFoundError('Report not found.')
  }

  const reporter =
    typeof report.reporter === 'object' && report.reporter !== null
      ? (report.reporter as User)
      : null
  const reporterId = reporter?.id ?? getRelId(report.reporter) ?? 0

  const resolvedBy =
    typeof report.resolvedBy === 'object' && report.resolvedBy !== null
      ? (report.resolvedBy as User)
      : null

  const targetType = report.targetType as ReportTargetType

  let targetListingDto: AdminReportDetailDto['targetListing'] = null
  let targetUserDto: AdminReportDetailDto['targetUser'] = null
  let targetConversationDto: AdminReportDetailDto['targetConversation'] = null
  let suspendableTargetUser: AdminReportDetailDto['suspendableTargetUser'] = null
  let removableTargetListing: AdminReportDetailDto['removableTargetListing'] = null

  let relatedTargetWhere: Where = { id: { equals: -1 } }

  if (targetType === 'LISTING') {
    const listingId = getRelId(report.targetListing)
    if (listingId) {
      relatedTargetWhere = {
        and: [{ targetType: { equals: 'LISTING' } }, { targetListing: { equals: listingId } }],
      }
      const listing =
        typeof report.targetListing === 'object' && report.targetListing !== null
          ? (report.targetListing as Listing)
          : await payload
              .findByID({
                collection: 'listings',
                id: listingId,
                depth: 1,
                overrideAccess: true,
              })
              .catch(() => null)

      if (listing) {
        const seller =
          typeof listing.seller === 'object' && listing.seller !== null
            ? (listing.seller as User)
            : getRelId(listing.seller)
              ? await payload
                  .findByID({
                    collection: 'users',
                    id: getRelId(listing.seller)!,
                    overrideAccess: true,
                  })
                  .catch(() => null)
              : null

        targetListingDto = {
          id: listing.id,
          title: listing.title,
          pricePkr: listing.price ?? 0,
          status: listing.status,
          availability: listing.availability,
          sellerId: seller?.id ?? getRelId(listing.seller) ?? 0,
          sellerName: seller?.displayName?.trim() || seller?.fullName || 'Unknown seller',
          adminHref: `/admin/products/${listing.id}`,
        }

        if (listing.status !== 'REMOVED') {
          removableTargetListing = {
            id: listing.id,
            title: listing.title,
            status: listing.status,
          }
        }
        if (seller && seller.role !== 'ADMIN' && seller.accountStatus !== 'SUSPENDED') {
          suspendableTargetUser = {
            id: seller.id,
            displayName: seller.displayName?.trim() || seller.fullName,
            accountStatus: seller.accountStatus,
          }
        }
      }
    }
  } else if (targetType === 'USER') {
    const userId = getRelId(report.targetUser)
    if (userId) {
      relatedTargetWhere = {
        and: [{ targetType: { equals: 'USER' } }, { targetUser: { equals: userId } }],
      }
      const targetUser =
        typeof report.targetUser === 'object' && report.targetUser !== null
          ? (report.targetUser as User)
          : await payload
              .findByID({
                collection: 'users',
                id: userId,
                overrideAccess: true,
              })
              .catch(() => null)

      if (targetUser) {
        targetUserDto = {
          id: targetUser.id,
          displayName: targetUser.displayName?.trim() || targetUser.fullName,
          fullName: targetUser.fullName,
          email: targetUser.email,
          accountStatus: targetUser.accountStatus,
          role: targetUser.role,
          adminHref: `/admin/users/${targetUser.id}`,
        }
        if (targetUser.role !== 'ADMIN' && targetUser.accountStatus !== 'SUSPENDED') {
          suspendableTargetUser = {
            id: targetUser.id,
            displayName: targetUser.displayName?.trim() || targetUser.fullName,
            accountStatus: targetUser.accountStatus,
          }
        }
      }
    }
  } else {
    // CONVERSATION report: strictly scope message access to the single reported conversation.
    const convId = getRelId(report.targetConversation)
    if (convId) {
      relatedTargetWhere = {
        and: [
          { targetType: { equals: 'CONVERSATION' } },
          { targetConversation: { equals: convId } },
        ],
      }
      const conv = await payload
        .findByID({
          collection: 'conversations',
          id: convId,
          depth: 1,
          overrideAccess: true,
        })
        .catch(() => null)

      if (conv) {
        const listing =
          typeof conv.listing === 'object' && conv.listing !== null
            ? (conv.listing as Listing)
            : null
        const buyer =
          typeof conv.buyer === 'object' && conv.buyer !== null ? (conv.buyer as User) : null
        const seller =
          typeof conv.seller === 'object' && conv.seller !== null ? (conv.seller as User) : null

        const messagesRes = await payload.find({
          collection: 'messages',
          where: { conversation: { equals: conv.id } },
          sort: 'createdAt',
          limit: 500,
          depth: 0,
          overrideAccess: true,
        })

        const sortedMessages = [...messagesRes.docs].sort((a: Message, b: Message) => {
          const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          return diff !== 0 ? diff : a.id - b.id
        })

        const buyerId = buyer?.id ?? getRelId(conv.buyer) ?? 0
        const sellerId = seller?.id ?? getRelId(conv.seller) ?? 0

        targetConversationDto = {
          id: conv.id,
          listingId: listing?.id ?? getRelId(conv.listing) ?? 0,
          listingTitle: listing?.title ?? `Listing #${getRelId(conv.listing) ?? '?'}`,
          listingStatus: listing?.status ?? 'REMOVED',
          listingAvailability: listing?.availability ?? 'ACTIVE',
          listingAdminHref: `/admin/products/${listing?.id ?? getRelId(conv.listing) ?? 0}`,
          buyerId,
          buyerName: buyer?.displayName?.trim() || buyer?.fullName || 'Buyer',
          buyerEmail: buyer?.email ?? '',
          buyerAccountStatus: buyer?.accountStatus ?? 'PENDING',
          buyerAdminHref: `/admin/users/${buyerId}`,
          sellerId,
          sellerName: seller?.displayName?.trim() || seller?.fullName || 'Seller',
          sellerEmail: seller?.email ?? '',
          sellerAccountStatus: seller?.accountStatus ?? 'PENDING',
          sellerAdminHref: `/admin/users/${sellerId}`,
          messages: sortedMessages.map((msg) => {
            const senderId = getRelId(msg.sender) ?? 0
            const isBuyer = senderId === buyerId
            return {
              id: msg.id,
              senderId,
              senderName: isBuyer
                ? buyer?.displayName?.trim() || buyer?.fullName || 'Buyer'
                : seller?.displayName?.trim() || seller?.fullName || 'Seller',
              senderRole: isBuyer ? 'BUYER' : 'SELLER',
              body: msg.body,
              createdAt: msg.createdAt,
            }
          }),
        }

        if (listing && listing.status !== 'REMOVED') {
          removableTargetListing = {
            id: listing.id,
            title: listing.title,
            status: listing.status,
          }
        }

        const counterparty = reporterId === buyerId ? seller : buyer
        if (
          counterparty &&
          counterparty.role !== 'ADMIN' &&
          counterparty.accountStatus !== 'SUSPENDED'
        ) {
          suspendableTargetUser = {
            id: counterparty.id,
            displayName: counterparty.displayName?.trim() || counterparty.fullName,
            accountStatus: counterparty.accountStatus,
          }
        }
      }
    }
  }

  const relatedRes = await payload.find({
    collection: 'reports',
    where: {
      and: [relatedTargetWhere, { id: { not_equals: report.id } }],
    },
    sort: '-createdAt',
    limit: 20,
    depth: 1,
    overrideAccess: true,
  })

  return {
    id: report.id,
    targetType,
    reason: report.reason as ReportReason,
    details: report.details,
    status: report.status as ReportStatus,
    resolutionNote: report.resolutionNote ?? null,
    createdAt: report.createdAt,
    resolvedAt: report.resolvedAt ?? null,
    resolvedByName: resolvedBy
      ? resolvedBy.displayName?.trim() || resolvedBy.fullName
      : null,
    reporter: {
      id: reporterId,
      displayName: reporter?.displayName?.trim() || reporter?.fullName || 'Unknown user',
      email: reporter?.email ?? '',
      accountStatus: reporter?.accountStatus ?? 'PENDING',
      adminHref: `/admin/users/${reporterId}`,
    },
    targetListing: targetListingDto,
    targetUser: targetUserDto,
    targetConversation: targetConversationDto,
    suspendableTargetUser,
    removableTargetListing,
    relatedReports: relatedRes.docs.map((item) => {
      const rep =
        typeof item.reporter === 'object' && item.reporter !== null ? (item.reporter as User) : null
      return {
        id: item.id,
        reason: item.reason as ReportReason,
        status: item.status as ReportStatus,
        reporterName: rep?.displayName?.trim() || rep?.fullName || 'Unknown user',
        createdAt: item.createdAt,
      }
    }),
  }
}

export async function reviewAdminReport(
  actor: Actor,
  reportId: number,
  rawInput: unknown,
): Promise<AdminReportDetailDto> {
  const admin = assertAdmin(actor)
  await enforceAdminReportRateLimit(admin.userId)

  if (!Number.isInteger(reportId) || reportId <= 0) {
    throw new NotFoundError('Report not found.')
  }

  const input = adminReviewReportActionSchema.parse(rawInput)
  const payload = await getPayloadClient()

  const current = await payload
    .findByID({
      collection: 'reports',
      id: reportId,
      depth: 1,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!current) {
    throw new NotFoundError('Report not found.')
  }

  if (input.expectedStatus && current.status !== input.expectedStatus) {
    throw new ConflictError(
      `Report status is currently ${current.status}. Please refresh before acting.`,
    )
  }

  const isCurrentlyActive = current.status === 'OPEN' || current.status === 'REVIEWING'
  if (!isCurrentlyActive) {
    throw new ConflictError(`Closed reports (${current.status}) cannot be modified.`)
  }

  if (input.action === 'START_REVIEW') {
    if (current.status !== 'OPEN') {
      throw new ConflictError('Only OPEN reports can move to REVIEWING.')
    }

    await withPayloadTransaction(payload, async (req) => {
      const fresh = await payload.findByID({
        collection: 'reports',
        id: reportId,
        overrideAccess: true,
        req,
      })
      if (fresh.status !== 'OPEN') {
        throw new ConflictError('Report status changed concurrently. Please refresh.')
      }
      await payload.update({
        collection: 'reports',
        id: reportId,
        overrideAccess: true,
        req,
        data: {
          status: 'REVIEWING',
        },
      })
    })

    return getAdminReportDetail(actor, reportId)
  }

  const note = input.resolutionNote?.trim() ?? ''
  if (note.length < 5) {
    throw new ValidationError('Provide a clear resolution reason (at least 5 characters).')
  }

  if (input.action === 'REMOVE_LISTING') {
    let listingId: number | null = null
    if (current.targetType === 'LISTING') {
      listingId = getRelId(current.targetListing)
    } else if (current.targetType === 'CONVERSATION') {
      const conv =
        typeof current.targetConversation === 'object' && current.targetConversation !== null
          ? (current.targetConversation as Conversation)
          : getRelId(current.targetConversation)
            ? await payload
                .findByID({
                  collection: 'conversations',
                  id: getRelId(current.targetConversation)!,
                  depth: 0,
                  overrideAccess: true,
                })
                .catch(() => null)
            : null
      listingId = getRelId(conv?.listing)
    }

    if (!listingId) {
      throw new ValidationError('This report does not have an associated listing to remove.')
    }

    await removeListingByAdmin(actor, listingId, { reason: note })
  } else if (input.action === 'SUSPEND_USER') {
    let targetUserId: number | null = null
    if (current.targetType === 'USER') {
      targetUserId = getRelId(current.targetUser)
    } else if (current.targetType === 'LISTING') {
      const listing =
        typeof current.targetListing === 'object' && current.targetListing !== null
          ? (current.targetListing as Listing)
          : getRelId(current.targetListing)
            ? await payload
                .findByID({
                  collection: 'listings',
                  id: getRelId(current.targetListing)!,
                  depth: 0,
                  overrideAccess: true,
                })
                .catch(() => null)
            : null
      targetUserId = getRelId(listing?.seller)
    } else if (current.targetType === 'CONVERSATION') {
      const conv =
        typeof current.targetConversation === 'object' && current.targetConversation !== null
          ? (current.targetConversation as Conversation)
          : getRelId(current.targetConversation)
            ? await payload
                .findByID({
                  collection: 'conversations',
                  id: getRelId(current.targetConversation)!,
                  depth: 0,
                  overrideAccess: true,
                })
                .catch(() => null)
            : null
      if (conv) {
        const reporterId = getRelId(current.reporter)
        const buyerId = getRelId(conv.buyer)
        const sellerId = getRelId(conv.seller)
        targetUserId = reporterId === buyerId ? sellerId : buyerId
      }
    }

    if (!targetUserId) {
      throw new ValidationError('No suspendable user could be resolved from this report.')
    }

    await suspendUser(actor, targetUserId, { reason: note })
  }

  const nextStatus: ReportStatus = input.action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED'
  const nowIso = new Date().toISOString()

  await withPayloadTransaction(payload, async (req) => {
    const fresh = await payload.findByID({
      collection: 'reports',
      id: reportId,
      overrideAccess: true,
      req,
    })
    if (fresh.status !== 'OPEN' && fresh.status !== 'REVIEWING') {
      throw new ConflictError('Report has already been closed concurrently.')
    }
    if (input.expectedStatus && fresh.status !== input.expectedStatus) {
      throw new ConflictError(
        `Report status changed concurrently to ${fresh.status}. Please refresh.`,
      )
    }

    await payload.update({
      collection: 'reports',
      id: reportId,
      overrideAccess: true,
      req,
      data: {
        status: nextStatus,
        resolutionNote: note,
        resolvedBy: admin.userId,
        resolvedAt: nowIso,
        activeUniqueKey: null,
      },
    })
  })

  return getAdminReportDetail(actor, reportId)
}
