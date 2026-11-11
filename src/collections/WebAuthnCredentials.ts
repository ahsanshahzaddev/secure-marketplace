import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const WebAuthnCredentials: CollectionConfig = {
  slug: 'webauthn-credentials',
  access: defaultDenyCollectionAccess,
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'credentialId',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'publicKey',
      type: 'text',
      required: true,
    },
    {
      name: 'counter',
      type: 'number',
      required: true,
      defaultValue: 0,
      min: 0,
    },
    {
      name: 'transports',
      type: 'json',
    },
    {
      name: 'deviceLabel',
      type: 'text',
    },
  ],
}
