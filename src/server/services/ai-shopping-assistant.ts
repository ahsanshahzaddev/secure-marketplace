import { aiShoppingAssistantRequestSchema } from '@/lib/validation/public'
import {
  askGeminiShoppingAssistant,
  type AskShoppingAssistantInput,
  type PublicListingAssistantContext,
} from '../providers/gemini-shopping-assistant'
import { defaultRateLimitStore } from '../security/rate-limit'
import type { Actor } from './actor'
import { ForbiddenError, RateLimitError, ValidationError } from './errors'
import { getPublicListingDetail } from './public-listings'

export interface ShoppingAssistantResponseDto {
  reply: string
  listingId: number
}

export interface AskShoppingAssistantServiceOptions {
  /**
   * Optional test hook allowing automated tests to mock the Gemini provider call.
   */
  askProvider?: (input: AskShoppingAssistantInput) => Promise<string>
}

/**
 * Answers buyer questions about a single publicly visible listing using Gemini.
 * Works for both public visitors and authenticated users (matching public storefront rules).
 * Authoritative listing context is always constructed server-side from PublicListingDetailDto.
 */
export async function askPublicListingShoppingAssistant(
  actor: Actor,
  rawInput: unknown,
  meta: { ip?: string | null } = {},
  options: AskShoppingAssistantServiceOptions = {},
): Promise<ShoppingAssistantResponseDto> {
  if (actor.kind !== 'anonymous' && actor.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Your account has been suspended.')
  }

  const rateKey =
    actor.kind === 'anonymous'
      ? `ai-shop:ip:${meta.ip ?? 'unknown'}`
      : `ai-shop:user:${actor.userId}`

  const rate = await defaultRateLimitStore.consume(rateKey, {
    limit: 15,
    windowMs: 15 * 60 * 1000,
  })
  if (!rate.allowed) {
    throw new RateLimitError(rate.retryAfterSeconds)
  }

  const parsed = aiShoppingAssistantRequestSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? 'Invalid shopping assistant request.',
    )
  }

  // Strictly reuse the public listing service (enforces APPROVED + ACTIVE + VERIFIED seller -> 404 otherwise).
  const detail = await getPublicListingDetail(String(parsed.data.listingId))
  const pub = detail.listing

  // Explicitly allow-listed public context only — zero private seller, KYC, or ownership data.
  const listingContext: PublicListingAssistantContext = {
    title: pub.title,
    description: pub.description,
    pricePkr: pub.pricePkr,
    condition: pub.condition,
    categoryName: pub.category?.name ?? null,
    photoCount: pub.photoFileIds.length,
    createdAt: pub.createdAt,
    sellerDisplayName: pub.seller.displayName,
    sellerIsVerified: pub.seller.isVerified,
    sellerMemberSince: pub.seller.memberSince,
    sellerActiveListingCount: pub.seller.activeListingCount,
  }

  const runAssistant = options.askProvider ?? askGeminiShoppingAssistant
  const reply = await runAssistant({
    listing: listingContext,
    message: parsed.data.message,
    history: parsed.data.history,
  })

  return {
    reply,
    listingId: pub.id,
  }
}
