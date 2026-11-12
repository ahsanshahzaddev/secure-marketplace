import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const Reports: CollectionConfig = {
  slug: 'reports',
  access: defaultDenyCollectionAccess,
  indexes: [
    { fields: ['status', 'createdAt'] },
    { fields: ['targetType', 'status'] },
    { fields: ['reporter', 'status'] },
    { fields: ['targetListing', 'status'] },
    { fields: ['targetUser', 'status'] },
    { fields: ['targetConversation', 'status'] },
  ],
  fields: [
    {
      name: 'reporter',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'targetType',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'Listing', value: 'LISTING' },
        { label: 'User', value: 'USER' },
        { label: 'Conversation', value: 'CONVERSATION' },
      ],
    },
    {
      name: 'targetListing',
      type: 'relationship',
      relationTo: 'listings',
      index: true,
    },
    {
      name: 'targetUser',
      type: 'relationship',
      relationTo: 'users',
      index: true,
    },
    {
      name: 'targetConversation',
      type: 'relationship',
      relationTo: 'conversations',
      index: true,
    },
    {
      name: 'reason',
      type: 'select',
      required: true,
      options: [
        { label: 'Scam or Fraud', value: 'SCAM_OR_FRAUD' },
        { label: 'Counterfeit or Stolen', value: 'COUNTERFEIT_OR_STOLEN' },
        { label: 'Prohibited Item', value: 'PROHIBITED_ITEM' },
        { label: 'Harassment or Abuse', value: 'HARASSMENT_OR_ABUSE' },
        { label: 'Misleading Information', value: 'MISLEADING_INFO' },
        { label: 'Other', value: 'OTHER' },
      ],
    },
    {
      name: 'details',
      type: 'textarea',
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'OPEN',
      index: true,
      options: [
        { label: 'Open', value: 'OPEN' },
        { label: 'Reviewing', value: 'REVIEWING' },
        { label: 'Resolved', value: 'RESOLVED' },
        { label: 'Dismissed', value: 'DISMISSED' },
      ],
    },
    {
      name: 'resolutionNote',
      type: 'textarea',
    },
    {
      name: 'resolvedBy',
      type: 'relationship',
      relationTo: 'users',
    },
    {
      name: 'resolvedAt',
      type: 'date',
    },
    {
      // Populated while OPEN/REVIEWING (`${reporter}:${targetType}:${targetId}`); cleared on close so SQLite enforces one active report per (reporter, target).
      name: 'activeUniqueKey',
      type: 'text',
      unique: true,
      index: true,
      hidden: true,
    },
  ],
}
