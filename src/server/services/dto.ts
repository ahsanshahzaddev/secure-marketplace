import type { Category, User } from '@/payload-types'
import type { AccountStatus, UserRole } from './actor'

/**
 * Explicit DTO convention: services always map raw Payload documents into
 * explicit, allow-listed DTOs so sensitive fields (e.g., passwordHash, tokenHash)
 * can never leak across API or RSC boundaries.
 */
export interface UserSelfDto {
  id: number
  fullName: string
  displayName: string
  email: string
  phone: string
  role: UserRole
  accountStatus: AccountStatus
  emailVerified: boolean
  phoneVerified: boolean
  verifiedAt: string | null
  city: string | null
  bio: string | null
  createdAt: string
}

export interface PublicProfileDto {
  id: number
  displayName: string
  isVerified: boolean
  city: string | null
  bio: string | null
  memberSince: string
}

export interface CategoryDto {
  id: number
  name: string
  slug: string
  isActive: boolean
}

export function toUserSelfDto(doc: User): UserSelfDto {
  return {
    id: doc.id,
    fullName: doc.fullName,
    displayName: doc.displayName,
    email: doc.email,
    phone: doc.phone,
    role: doc.role,
    accountStatus: doc.accountStatus,
    emailVerified: Boolean(doc.emailVerifiedAt),
    phoneVerified: Boolean(doc.phoneVerifiedAt),
    verifiedAt: doc.verifiedAt ?? null,
    city: doc.city ?? null,
    bio: doc.bio ?? null,
    createdAt: doc.createdAt,
  }
}

export function toPublicProfileDto(doc: User): PublicProfileDto {
  return {
    id: doc.id,
    displayName: doc.displayName,
    isVerified: doc.accountStatus === 'VERIFIED',
    city: doc.city ?? null,
    bio: doc.bio ?? null,
    memberSince: doc.createdAt,
  }
}

export function toCategoryDto(doc: Category): CategoryDto {
  return {
    id: doc.id,
    name: doc.name,
    slug: doc.slug,
    isActive: doc.isActive,
  }
}
