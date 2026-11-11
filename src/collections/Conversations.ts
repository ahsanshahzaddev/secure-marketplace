import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const Conversations: CollectionConfig = {
  slug: 'conversations',
  access: defaultDenyCollectionAccess,
  indexes: [
    { unique: true, fields: ['listing', 'buyer'] },
    { fields: ['buyer', 'lastMessageAt'] },
    { fields: ['seller', 'lastMessageAt'] },
  ],
  fields: [
    {
      name: 'listing',
      type: 'relationship',
      relationTo: 'listings',
      required: true,
      index: true,
    },
    {
      name: 'buyer',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'seller',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'lastMessageAt',
      type: 'date',
      index: true,
    },
  ],
}
