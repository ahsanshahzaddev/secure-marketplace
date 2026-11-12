import type { AuthStrategy, CollectionConfig } from 'payload'
import { parseSessionCookieFromHeader } from '../server/security/cookies'
import { resolveSessionUserWithPayload } from '../server/security/session-lookup'
import { defaultDenyAuthAccess } from './access'

/**
 * Custom opaque-session authentication strategy (ADR 001).
 * Extracts the HttpOnly session cookie, hashes it with HMAC-SHA256,
 * and resolves non-suspended users from the `sessions` collection.
 */
const opaqueSessionStrategy: AuthStrategy = {
  name: 'opaque-session',
  authenticate: async ({ payload, headers }) => {
    const rawToken = parseSessionCookieFromHeader(headers.get('cookie'))
    const user = await resolveSessionUserWithPayload(payload, rawToken)
    if (!user) {
      return { user: null }
    }
    return {
      user: {
        ...user,
        collection: 'users',
      },
    }
  },
}

export const Users: CollectionConfig = {
  slug: 'users',
  auth: {
    disableLocalStrategy: true,
    strategies: [opaqueSessionStrategy],
  },
  access: defaultDenyAuthAccess,
  admin: {
    useAsTitle: 'email',
  },
  indexes: [
    { fields: ['role', 'accountStatus'] },
    { fields: ['accountStatus', 'createdAt'] },
  ],
  fields: [
    {
      name: 'fullName',
      type: 'text',
      required: true,
    },
    {
      name: 'displayName',
      type: 'text',
      required: true,
    },
    {
      name: 'email',
      type: 'email',
      required: true,
      unique: true,
      index: true,
      hooks: {
        beforeValidate: [
          ({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
        ],
      },
    },
    {
      name: 'phone',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'passwordHash',
      type: 'text',
      required: true,
      hidden: true,
      access: {
        read: () => false,
        create: () => false,
        update: () => false,
      },
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'USER',
      index: true,
      options: [
        { label: 'User', value: 'USER' },
        { label: 'Admin', value: 'ADMIN' },
      ],
    },
    {
      name: 'accountStatus',
      type: 'select',
      required: true,
      defaultValue: 'PENDING',
      index: true,
      options: [
        { label: 'Pending', value: 'PENDING' },
        { label: 'Under Review', value: 'UNDER_REVIEW' },
        { label: 'More Info Required', value: 'MORE_INFO_REQUIRED' },
        { label: 'Verified', value: 'VERIFIED' },
        { label: 'Rejected', value: 'REJECTED' },
        { label: 'Suspended', value: 'SUSPENDED' },
      ],
    },
    {
      name: 'emailVerifiedAt',
      type: 'date',
    },
    {
      name: 'phoneVerifiedAt',
      type: 'date',
    },
    {
      name: 'verifiedAt',
      type: 'date',
    },
    {
      name: 'suspensionReason',
      type: 'textarea',
    },
    {
      name: 'avatar',
      type: 'relationship',
      relationTo: 'stored-files',
    },
    {
      name: 'bio',
      type: 'textarea',
    },
    {
      name: 'city',
      type: 'text',
      index: true,
    },
    {
      name: 'showCity',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'failedLoginCount',
      type: 'number',
      required: true,
      defaultValue: 0,
      min: 0,
    },
    {
      name: 'lockedUntil',
      type: 'date',
    },
  ],
}
