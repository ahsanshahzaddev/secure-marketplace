import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const OneTimeTokens: CollectionConfig = {
  slug: 'one-time-tokens',
  access: defaultDenyCollectionAccess,
  indexes: [{ fields: ['user', 'type'] }, { fields: ['expiresAt', 'usedAt'] }],
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      index: true,
      options: [
        // Legacy records remain readable for migration/security fixtures only.
        { label: 'Email Verification (Legacy)', value: 'EMAIL_VERIFY' },
        { label: 'Password Reset', value: 'PASSWORD_RESET' },
        { label: 'Phone OTP', value: 'PHONE_OTP' },
        { label: 'WebAuthn Challenge', value: 'WEBAUTHN_CHALLENGE' },
      ],
    },
    {
      name: 'tokenHash',
      type: 'text',
      required: true,
      index: true,
      hidden: true,
    },
    {
      name: 'expiresAt',
      type: 'date',
      required: true,
      index: true,
    },
    {
      name: 'attempts',
      type: 'number',
      required: true,
      defaultValue: 0,
      min: 0,
    },
    {
      name: 'usedAt',
      type: 'date',
    },
    {
      name: 'metadata',
      type: 'json',
    },
  ],
}
