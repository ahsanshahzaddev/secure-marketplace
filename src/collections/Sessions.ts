import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const Sessions: CollectionConfig = {
  slug: 'sessions',
  access: defaultDenyCollectionAccess,
  indexes: [
    { fields: ['user', 'revokedAt'] },
    { fields: ['expiresAt', 'revokedAt'] },
  ],
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'tokenHash',
      type: 'text',
      required: true,
      unique: true,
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
      name: 'revokedAt',
      type: 'date',
      index: true,
    },
    {
      name: 'ip',
      type: 'text',
    },
    {
      name: 'userAgent',
      type: 'text',
    },
  ],
}
