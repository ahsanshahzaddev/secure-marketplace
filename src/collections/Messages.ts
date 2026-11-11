import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const Messages: CollectionConfig = {
  slug: 'messages',
  access: defaultDenyCollectionAccess,
  indexes: [{ fields: ['conversation', 'createdAt'] }],
  fields: [
    {
      name: 'conversation',
      type: 'relationship',
      relationTo: 'conversations',
      required: true,
      index: true,
    },
    {
      name: 'sender',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'body',
      type: 'textarea',
      required: true,
    },
    {
      name: 'readAt',
      type: 'date',
      index: true,
    },
  ],
}
