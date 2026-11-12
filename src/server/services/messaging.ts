import type { Conversation, Listing, Message, User } from '@/payload-types'
import {
  messageStreamQuerySchema,
  sendMessageSchema,
  startConversationSchema,
} from '@/lib/validation/messaging'
import { messageEventBus, type RealtimeMessagePayload } from '../realtime/message-bus'
import { defaultRateLimitStore } from '../security/rate-limit'
import { resolveSessionUserWithPayload } from '../security/session-lookup'
import { assertAuthenticated, assertVerified, type Actor } from './actor'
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

export interface ConversationCounterpartyDto {
  id: number
  displayName: string
  isVerified: boolean
  avatarFileId: number | null
}

export interface ConversationListingRefDto {
  id: number
  slugId: string
  title: string
  pricePkr: number
  thumbnailFileId: number | null
  status: Listing['status']
  availability: Listing['availability']
  isPubliclyVisible: boolean
}

export interface ConversationSummaryDto {
  id: number
  listing: ConversationListingRefDto
  counterparty: ConversationCounterpartyDto
  viewerRole: 'BUYER' | 'SELLER'
  lastMessagePreview: string | null
  lastMessageAt: string | null
  unreadCount: number
  isReadOnly: boolean
  readOnlyReason: string | null
  createdAt: string
}

export interface MessageItemDto {
  id: number
  conversationId: number
  senderId: number
  isOwnMessage: boolean
  body: string
  readAt: string | null
  createdAt: string
}

export interface ConversationDetailDto {
  conversation: ConversationSummaryDto
  messages: MessageItemDto[]
}

function getRelId(rel: number | { id: number } | null | undefined): number | null {
  if (!rel) return null
  return typeof rel === 'object' ? rel.id : rel
}

function assertNotSuspendedActor(actor: Actor) {
  const authed = assertAuthenticated(actor)
  if (authed.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Suspended accounts cannot access messaging.')
  }
  return authed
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

function stableCompareMessages(
  a: Pick<Message, 'createdAt' | 'id'>,
  b: Pick<Message, 'createdAt' | 'id'>,
): number {
  const timeA = new Date(a.createdAt).getTime()
  const timeB = new Date(b.createdAt).getTime()
  if (timeA !== timeB) return timeA - timeB
  return a.id - b.id
}

function computeReadOnlyState(
  listing: Listing | null,
  buyer: User | null,
  seller: User | null,
): { isReadOnly: boolean; reason: string | null } {
  if (!listing) {
    return { isReadOnly: true, reason: 'This listing is no longer available.' }
  }
  if (listing.status === 'REMOVED') {
    return {
      isReadOnly: true,
      reason: 'This conversation is read-only because the listing was removed by moderation.',
    }
  }
  if (listing.availability === 'SOLD') {
    return {
      isReadOnly: true,
      reason: 'This conversation is read-only because the listing has been marked as sold.',
    }
  }
  if (listing.status !== 'APPROVED') {
    return {
      isReadOnly: true,
      reason: 'This conversation is read-only because the listing is not currently approved.',
    }
  }
  if (!buyer || buyer.accountStatus !== 'VERIFIED' || !seller || seller.accountStatus !== 'VERIFIED') {
    return {
      isReadOnly: true,
      reason:
        'This conversation is read-only because one of the participants is suspended or no longer verified.',
    }
  }
  return { isReadOnly: false, reason: null }
}

async function fetchListingCoverPhotoMap(listingIds: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>()
  if (listingIds.length === 0) return map
  const payload = await getPayloadClient()
  const files = await payload.find({
    collection: 'stored-files',
    where: {
      and: [
        { listing: { in: listingIds } },
        { kind: { equals: 'LISTING_PHOTO' } },
        { supersededAt: { exists: false } },
      ],
    },
    sort: 'sortOrder',
    limit: Math.max(listingIds.length * 6, 30),
    depth: 0,
    overrideAccess: true,
  })
  for (const file of files.docs) {
    const lid = getRelId(file.listing)
    if (lid && !map.has(lid)) {
      map.set(lid, file.id)
    }
  }
  return map
}

function toMessageDto(doc: Message, viewerId: number): MessageItemDto {
  const convId = getRelId(doc.conversation) ?? 0
  const senderId = getRelId(doc.sender) ?? 0
  return {
    id: doc.id,
    conversationId: convId,
    senderId,
    isOwnMessage: senderId === viewerId,
    body: doc.body,
    readAt: doc.readAt ?? null,
    createdAt: doc.createdAt,
  }
}

function toRealtimeMessage(doc: Message): RealtimeMessagePayload {
  return {
    id: doc.id,
    conversationId: getRelId(doc.conversation) ?? 0,
    senderId: getRelId(doc.sender) ?? 0,
    body: doc.body,
    readAt: doc.readAt ?? null,
    createdAt: doc.createdAt,
  }
}

/**
 * Single central participant authorization gate used by EVERY messaging operation
 * (read conversation, list messages, send message, mark read, unread counts, SSE delivery).
 * Non-participants receive a consistent NotFoundError (404).
 */
export async function assertParticipant(conversationId: number, actor: Actor): Promise<{
  viewerId: number
  viewerRole: 'BUYER' | 'SELLER'
  conversation: Conversation
  buyerId: number
  sellerId: number
  buyer: User | null
  seller: User | null
  listing: Listing | null
}> {
  const authed = assertNotSuspendedActor(actor)

  if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
    throw new NotFoundError('Conversation not found.')
  }

  const payload = await getPayloadClient()
  const conversation = await payload
    .findByID({
      collection: 'conversations',
      id: conversationId,
      depth: 1,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!conversation) {
    throw new NotFoundError('Conversation not found.')
  }

  const buyerObj = typeof conversation.buyer === 'object' ? conversation.buyer : null
  const sellerObj = typeof conversation.seller === 'object' ? conversation.seller : null
  const listingObj = typeof conversation.listing === 'object' ? conversation.listing : null

  const buyerId = getRelId(conversation.buyer) ?? 0
  const sellerId = getRelId(conversation.seller) ?? 0

  if (buyerId !== authed.userId && sellerId !== authed.userId) {
    throw new NotFoundError('Conversation not found.')
  }

  return {
    viewerId: authed.userId,
    viewerRole: buyerId === authed.userId ? 'BUYER' : 'SELLER',
    conversation,
    buyerId,
    sellerId,
    buyer: buyerObj,
    seller: sellerObj,
    listing: listingObj,
  }
}

function buildConversationSummaryDto(params: {
  conversationId: number
  createdAt: string
  lastMessageAt: string | null
  viewerRole: 'BUYER' | 'SELLER'
  listing: Listing | null
  buyer: User | null
  seller: User | null
  thumbnailFileId: number | null
  lastMessagePreview: string | null
  unreadCount: number
}): ConversationSummaryDto {
  const counterpartyUser = params.viewerRole === 'BUYER' ? params.seller : params.buyer
  const sellerStatus = params.seller?.accountStatus ?? null
  const readOnly = computeReadOnlyState(params.listing, params.buyer, params.seller)

  return {
    id: params.conversationId,
    listing: {
      id: params.listing?.id ?? 0,
      slugId: params.listing ? makeListingSlugId(params.listing.id, params.listing.title) : '0',
      title: params.listing?.title ?? 'Unavailable listing',
      pricePkr: params.listing?.price ?? 0,
      thumbnailFileId: params.thumbnailFileId,
      status: params.listing?.status ?? 'REMOVED',
      availability: params.listing?.availability ?? 'ACTIVE',
      isPubliclyVisible: params.listing
        ? isListingPubliclyVisible(params.listing, sellerStatus)
        : false,
    },
    counterparty: {
      id: counterpartyUser?.id ?? 0,
      displayName: counterpartyUser?.displayName ?? 'SecureMarket User',
      isVerified: counterpartyUser?.accountStatus === 'VERIFIED',
      avatarFileId: getRelId(counterpartyUser?.avatar),
    },
    viewerRole: params.viewerRole,
    lastMessagePreview: params.lastMessagePreview,
    lastMessageAt: params.lastMessageAt,
    unreadCount: params.unreadCount,
    isReadOnly: readOnly.isReadOnly,
    readOnlyReason: readOnly.reason,
    createdAt: params.createdAt,
  }
}

async function fetchConversationMeta(conversationIds: number[], viewerId: number): Promise<{
  lastMessageByConv: Map<number, string>
  unreadCountByConv: Map<number, number>
}> {
  const lastMessageByConv = new Map<number, string>()
  const unreadCountByConv = new Map<number, number>()
  if (conversationIds.length === 0) {
    return { lastMessageByConv, unreadCountByConv }
  }

  const payload = await getPayloadClient()
  const messagesRes = await payload.find({
    collection: 'messages',
    where: {
      conversation: { in: conversationIds },
    },
    sort: '-createdAt',
    limit: Math.max(conversationIds.length * 40, 200),
    depth: 0,
    overrideAccess: true,
  })

  // Sort newest first with stable ID tie-breaker so first seen per conversation is latest message.
  const orderedDesc = [...messagesRes.docs].sort((a, b) => -stableCompareMessages(a, b))

  for (const msg of orderedDesc) {
    const cid = getRelId(msg.conversation)
    if (!cid) continue
    if (!lastMessageByConv.has(cid)) {
      const compact = msg.body.replace(/\s+/g, ' ').trim()
      lastMessageByConv.set(cid, compact.length > 96 ? `${compact.slice(0, 93)}...` : compact)
    }
    const senderId = getRelId(msg.sender)
    if (senderId !== viewerId && !msg.readAt) {
      unreadCountByConv.set(cid, (unreadCountByConv.get(cid) ?? 0) + 1)
    }
  }

  return { lastMessageByConv, unreadCountByConv }
}

/**
 * Start a buyer-seller conversation tied to a publicly visible listing (or reuse existing one),
 * persisting the initial message atomically and publishing via SSE post-commit.
 */
export async function startConversation(
  actor: Actor,
  rawInput: unknown,
): Promise<{
  conversation: ConversationSummaryDto
  message: MessageItemDto
  created: boolean
}> {
  const authed = assertVerified(actor)
  const parsed = startConversationSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid conversation request')
  }

  const input = parsed.data
  const payload = await getPayloadClient()

  const listing = await payload
    .findByID({
      collection: 'listings',
      id: input.listingId,
      depth: 1,
      overrideAccess: true,
    })
    .catch(() => null)

  const sellerObj =
    listing && typeof listing.seller === 'object' && listing.seller !== null ? listing.seller : null

  if (!listing || !sellerObj || !isListingPubliclyVisible(listing, sellerObj.accountStatus)) {
    throw new NotFoundError('Listing not found or unavailable for messaging.')
  }

  if (sellerObj.id === authed.userId) {
    throw new ValidationError('You cannot start a conversation on your own listing.')
  }

  const existing = await payload.find({
    collection: 'conversations',
    where: {
      and: [
        { listing: { equals: listing.id } },
        { buyer: { equals: authed.userId } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  if (existing.docs[0]) {
    const existingConv = existing.docs[0]
    const sent = await sendConversationMessage(actor, existingConv.id, { body: input.body })
    const summaryRes = await getConversationDetail(actor, existingConv.id)
    return {
      conversation: summaryRes.conversation,
      message: sent,
      created: false,
    }
  }

  const convRate = await defaultRateLimitStore.consume(`msg:new-conv:${authed.userId}`, {
    limit: 20,
    windowMs: 60 * 60_000,
  })
  if (!convRate.allowed) {
    throw new RateLimitError(convRate.retryAfterSeconds)
  }

  const msgRate = await defaultRateLimitStore.consume(`msg:send:${authed.userId}`, {
    limit: 30,
    windowMs: 60_000,
  })
  if (!msgRate.allowed) {
    throw new RateLimitError(msgRate.retryAfterSeconds)
  }

  const nowIso = new Date().toISOString()

  try {
    const createdResult = await withPayloadTransaction(payload, async (req) => {
      const conv = await payload.create({
        collection: 'conversations',
        overrideAccess: true,
        req,
        data: {
          listing: listing.id,
          buyer: authed.userId,
          seller: sellerObj.id,
          lastMessageAt: nowIso,
        },
      })

      const msg = await payload.create({
        collection: 'messages',
        overrideAccess: true,
        req,
        data: {
          conversation: conv.id,
          sender: authed.userId,
          body: input.body,
        },
      })

      return { conv, msg }
    })

    // Publish only after database transaction committed cleanly.
    await messageEventBus.publishToUsers([authed.userId, sellerObj.id], {
      type: 'message.created',
      conversationId: createdResult.conv.id,
      message: toRealtimeMessage(createdResult.msg),
    })

    const detail = await getConversationDetail(actor, createdResult.conv.id)
    return {
      conversation: detail.conversation,
      message: toMessageDto(createdResult.msg, authed.userId),
      created: true,
    }
  } catch (error) {
    // Handle concurrent creation race safely via DB unique `(listing, buyer)` fallback.
    if (!isUniqueConstraintError(error)) {
      throw error
    }

    const raceFound = await payload.find({
      collection: 'conversations',
      where: {
        and: [
          { listing: { equals: listing.id } },
          { buyer: { equals: authed.userId } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    const raceConv = raceFound.docs[0]
    if (!raceConv) {
      throw error
    }

    const sent = await sendConversationMessage(actor, raceConv.id, { body: input.body })
    const summaryRes = await getConversationDetail(actor, raceConv.id)
    return {
      conversation: summaryRes.conversation,
      message: sent,
      created: false,
    }
  }
}

/**
 * List conversations where the authenticated non-suspended user is buyer or seller.
 * Explicitly does NOT mutate readAt.
 */
export async function listOwnConversations(actor: Actor): Promise<ConversationSummaryDto[]> {
  const authed = assertNotSuspendedActor(actor)
  const payload = await getPayloadClient()

  const res = await payload.find({
    collection: 'conversations',
    where: {
      or: [{ buyer: { equals: authed.userId } }, { seller: { equals: authed.userId } }],
    },
    sort: '-lastMessageAt',
    limit: 100,
    depth: 1,
    overrideAccess: true,
  })

  if (res.docs.length === 0) return []

  const convIds = res.docs.map((c) => c.id)
  const listingIds = res.docs
    .map((c) => getRelId(c.listing))
    .filter((id): id is number => id !== null)

  const [photoMap, meta] = await Promise.all([
    fetchListingCoverPhotoMap(listingIds),
    fetchConversationMeta(convIds, authed.userId),
  ])

  const summaries = res.docs.map((conv) => {
    const buyerObj = typeof conv.buyer === 'object' ? conv.buyer : null
    const sellerObj = typeof conv.seller === 'object' ? conv.seller : null
    const listingObj = typeof conv.listing === 'object' ? conv.listing : null
    const buyerId = getRelId(conv.buyer) ?? 0
    const lid = getRelId(conv.listing)

    return buildConversationSummaryDto({
      conversationId: conv.id,
      createdAt: conv.createdAt,
      lastMessageAt: conv.lastMessageAt ?? null,
      viewerRole: buyerId === authed.userId ? 'BUYER' : 'SELLER',
      listing: listingObj,
      buyer: buyerObj,
      seller: sellerObj,
      thumbnailFileId: lid ? (photoMap.get(lid) ?? null) : null,
      lastMessagePreview: meta.lastMessageByConv.get(conv.id) ?? null,
      unreadCount: meta.unreadCountByConv.get(conv.id) ?? 0,
    })
  })

  summaries.sort((a, b) => {
    const tA = new Date(a.lastMessageAt ?? a.createdAt).getTime()
    const tB = new Date(b.lastMessageAt ?? b.createdAt).getTime()
    return tB - tA || b.id - a.id
  })

  return summaries
}

/**
 * Fetch conversation detail + full sorted message history for an authorized participant.
 * Does NOT implicitly mark messages as read (handled explicitly by `markConversationRead`).
 */
export async function getConversationDetail(
  actor: Actor,
  conversationId: number,
): Promise<ConversationDetailDto> {
  const part = await assertParticipant(conversationId, actor)
  const payload = await getPayloadClient()

  const [messagesRes, photoMap] = await Promise.all([
    payload.find({
      collection: 'messages',
      where: { conversation: { equals: part.conversation.id } },
      sort: 'createdAt',
      limit: 500,
      depth: 0,
      overrideAccess: true,
    }),
    part.listing ? fetchListingCoverPhotoMap([part.listing.id]) : Promise.resolve(new Map()),
  ])

  const sortedMessages = [...messagesRes.docs].sort(stableCompareMessages)
  const lastMsg = sortedMessages[sortedMessages.length - 1]
  const unreadCount = sortedMessages.filter(
    (m) => getRelId(m.sender) !== part.viewerId && !m.readAt,
  ).length

  const summary = buildConversationSummaryDto({
    conversationId: part.conversation.id,
    createdAt: part.conversation.createdAt,
    lastMessageAt: part.conversation.lastMessageAt ?? null,
    viewerRole: part.viewerRole,
    listing: part.listing,
    buyer: part.buyer,
    seller: part.seller,
    thumbnailFileId: part.listing ? (photoMap.get(part.listing.id) ?? null) : null,
    lastMessagePreview: lastMsg
      ? lastMsg.body.replace(/\s+/g, ' ').trim().slice(0, 96)
      : null,
    unreadCount,
  })

  return {
    conversation: summary,
    messages: sortedMessages.map((m) => toMessageDto(m, part.viewerId)),
  }
}

export async function sendConversationMessage(
  actor: Actor,
  conversationId: number,
  rawInput: unknown,
): Promise<MessageItemDto> {
  const part = await assertParticipant(conversationId, actor)

  const parsed = sendMessageSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid message text')
  }

  const readOnlyState = computeReadOnlyState(part.listing, part.buyer, part.seller)
  if (readOnlyState.isReadOnly) {
    throw new ConflictError(
      readOnlyState.reason ?? 'This conversation is read-only and cannot accept new messages.',
    )
  }

  const rate = await defaultRateLimitStore.consume(`msg:send:${part.viewerId}`, {
    limit: 30,
    windowMs: 60_000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const payload = await getPayloadClient()
  const nowIso = new Date().toISOString()

  const createdMessage = await withPayloadTransaction(payload, async (req) => {
    const msg = await payload.create({
      collection: 'messages',
      overrideAccess: true,
      req,
      data: {
        conversation: part.conversation.id,
        sender: part.viewerId,
        body: parsed.data.body,
      },
    })

    await payload.update({
      collection: 'conversations',
      id: part.conversation.id,
      overrideAccess: true,
      req,
      data: {
        lastMessageAt: nowIso,
      },
    })

    return msg
  })

  await messageEventBus.publishToUsers([part.buyerId, part.sellerId], {
    type: 'message.created',
    conversationId: part.conversation.id,
    message: toRealtimeMessage(createdMessage),
  })

  return toMessageDto(createdMessage, part.viewerId)
}

/**
 * Mark all unread messages sent by the counterparty as read (`readAt = now`)
 * when the participant explicitly opens the conversation.
 */
export async function markConversationRead(
  actor: Actor,
  conversationId: number,
): Promise<{ markedCount: number; readAt: string | null }> {
  const part = await assertParticipant(conversationId, actor)
  const payload = await getPayloadClient()

  const unreadRes = await payload.find({
    collection: 'messages',
    where: {
      and: [
        { conversation: { equals: part.conversation.id } },
        { sender: { not_equals: part.viewerId } },
        { readAt: { exists: false } },
      ],
    },
    limit: 500,
    depth: 0,
    overrideAccess: true,
  })

  if (unreadRes.docs.length === 0) {
    return { markedCount: 0, readAt: null }
  }

  const readAt = new Date().toISOString()

  await withPayloadTransaction(payload, async (req) => {
    for (const msg of unreadRes.docs) {
      await payload.update({
        collection: 'messages',
        id: msg.id,
        overrideAccess: true,
        req,
        data: { readAt },
      })
    }
  })

  await messageEventBus.publishToUsers([part.buyerId, part.sellerId], {
    type: 'conversation.read',
    conversationId: part.conversation.id,
    readerUserId: part.viewerId,
    readAt,
  })

  return { markedCount: unreadRes.docs.length, readAt }
}

export async function getUnreadMessageCount(actor: Actor): Promise<{ unreadCount: number }> {
  const authed = assertNotSuspendedActor(actor)
  const payload = await getPayloadClient()

  const convsRes = await payload.find({
    collection: 'conversations',
    where: {
      or: [{ buyer: { equals: authed.userId } }, { seller: { equals: authed.userId } }],
    },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })

  if (convsRes.docs.length === 0) {
    return { unreadCount: 0 }
  }

  const convIds = convsRes.docs.map((c) => c.id)
  const unreadRes = await payload.count({
    collection: 'messages',
    where: {
      and: [
        { conversation: { in: convIds } },
        { sender: { not_equals: authed.userId } },
        { readAt: { exists: false } },
      ],
    },
    overrideAccess: true,
  })

  return { unreadCount: unreadRes.totalDocs }
}

/**
 * Fetch missed messages with id > afterId across conversations the actor participates in.
 * Used during SSE reconnect catch-up.
 */
export async function listMissedMessagesAfterId(
  actor: Actor,
  rawQuery: unknown,
): Promise<RealtimeMessagePayload[]> {
  const authed = assertNotSuspendedActor(actor)
  const parsed = messageStreamQuerySchema.safeParse(rawQuery ?? {})
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid cursor')
  }

  const afterId = parsed.data.afterId
  if (afterId <= 0) return []

  const payload = await getPayloadClient()
  const convsRes = await payload.find({
    collection: 'conversations',
    where: {
      or: [{ buyer: { equals: authed.userId } }, { seller: { equals: authed.userId } }],
    },
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })

  if (convsRes.docs.length === 0) return []

  const convIds = convsRes.docs.map((c) => c.id)
  const missedRes = await payload.find({
    collection: 'messages',
    where: {
      and: [
        { conversation: { in: convIds } },
        { id: { greater_than: afterId } },
      ],
    },
    sort: 'createdAt',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })

  return [...missedRes.docs].sort(stableCompareMessages).map(toRealtimeMessage)
}

/**
 * Revalidate active session, participant access, and non-suspended status strictly before pushing an SSE event.
 */
export async function canDeliverConversationEvent(
  userId: number,
  conversationId: number,
  rawSessionToken?: string | null,
): Promise<boolean> {
  const payload = await getPayloadClient()

  if (rawSessionToken !== undefined) {
    const sessionUser = await resolveSessionUserWithPayload(payload, rawSessionToken)
    if (!sessionUser || sessionUser.id !== userId) {
      return false
    }
  }

  const freshUser = await payload
    .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true })
    .catch(() => null)

  if (!freshUser || freshUser.accountStatus === 'SUSPENDED') {
    return false
  }

  const freshActor: Actor =
    freshUser.role === 'ADMIN'
      ? {
          kind: 'admin',
          userId: freshUser.id,
          role: 'ADMIN',
          accountStatus: freshUser.accountStatus,
          email: freshUser.email,
          displayName: freshUser.displayName,
        }
      : {
          kind: 'user',
          userId: freshUser.id,
          role: 'USER',
          accountStatus: freshUser.accountStatus,
          email: freshUser.email,
          displayName: freshUser.displayName,
        }

  try {
    await assertParticipant(conversationId, freshActor)
    return true
  } catch {
    return false
  }
}
