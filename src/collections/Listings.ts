import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'
import { makeDecisionsField } from './shared'

export const Listings: CollectionConfig = {
  slug: 'listings',
  access: defaultDenyCollectionAccess,
  admin: {
    useAsTitle: 'title',
  },
  indexes: [
    { fields: ['status', 'availability', 'createdAt'] },
    { fields: ['category', 'status'] },
    { fields: ['seller', 'status'] },
  ],
  fields: [
    {
      name: 'seller',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'title',
      type: 'text',
      required: true,
      index: true,
    },
    {
      name: 'description',
      type: 'textarea',
    },
    {
      name: 'price',
      type: 'number',
      min: 1,
      index: true,
    },
    {
      name: 'condition',
      type: 'select',
      index: true,
      options: [
        { label: 'New', value: 'NEW' },
        { label: 'Like New', value: 'LIKE_NEW' },
        { label: 'Good', value: 'GOOD' },
        { label: 'Fair', value: 'FAIR' },
        { label: 'For Parts', value: 'FOR_PARTS' },
      ],
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
      index: true,
    },
    {
      name: 'serialNumber',
      type: 'text',
    },
    {
      name: 'ownershipNotes',
      type: 'textarea',
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'DRAFT',
      index: true,
      options: [
        { label: 'Draft', value: 'DRAFT' },
        { label: 'Pending', value: 'PENDING' },
        { label: 'Under Review', value: 'UNDER_REVIEW' },
        { label: 'Approved', value: 'APPROVED' },
        { label: 'Rejected', value: 'REJECTED' },
        { label: 'Removed', value: 'REMOVED' },
      ],
    },
    {
      name: 'availability',
      type: 'select',
      required: true,
      defaultValue: 'ACTIVE',
      index: true,
      options: [
        { label: 'Active', value: 'ACTIVE' },
        { label: 'Sold', value: 'SOLD' },
      ],
    },
    {
      name: 'rejectionReason',
      type: 'textarea',
    },
    {
      name: 'infoRequestMessage',
      type: 'textarea',
    },
    makeDecisionsField([
      { label: 'Under Review', value: 'UNDER_REVIEW' },
      { label: 'Approved', value: 'APPROVED' },
      { label: 'Rejected', value: 'REJECTED' },
      { label: 'More Info Required', value: 'MORE_INFO_REQUIRED' },
      { label: 'Removed', value: 'REMOVED' },
      { label: 'Restored', value: 'RESTORED' },
    ]),
    {
      name: 'approvedAt',
      type: 'date',
      index: true,
    },
    {
      name: 'submittedAt',
      type: 'date',
      index: true,
    },
    {
      name: 'aiVerification',
      type: 'json',
    },
  ],
}
