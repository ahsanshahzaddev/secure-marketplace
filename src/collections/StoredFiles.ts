import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const StoredFiles: CollectionConfig = {
  slug: 'stored-files',
  access: defaultDenyCollectionAccess,
  indexes: [
    { fields: ['owner', 'kind'] },
    { fields: ['application', 'kind'] },
    { fields: ['listing', 'kind'] },
    { fields: ['revision', 'kind'] },
  ],
  fields: [
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'CNIC Front', value: 'CNIC_FRONT' },
        { label: 'CNIC Back', value: 'CNIC_BACK' },
        { label: 'Selfie', value: 'SELFIE' },
        { label: 'Avatar', value: 'AVATAR' },
        { label: 'Listing Photo', value: 'LISTING_PHOTO' },
        { label: 'Ownership Invoice', value: 'OWNERSHIP_INVOICE' },
        { label: 'Ownership Warranty', value: 'OWNERSHIP_WARRANTY' },
        { label: 'Ownership Photo', value: 'OWNERSHIP_PHOTO' },
        { label: 'Ownership Other', value: 'OWNERSHIP_OTHER' },
      ],
    },
    {
      name: 'storageKey',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'originalNameSanitized',
      type: 'text',
      required: true,
    },
    {
      name: 'mimeType',
      type: 'text',
      required: true,
    },
    {
      name: 'sizeBytes',
      type: 'number',
      required: true,
      min: 1,
    },
    {
      name: 'application',
      type: 'relationship',
      relationTo: 'verification-applications',
      index: true,
    },
    {
      name: 'listing',
      type: 'relationship',
      relationTo: 'listings',
      index: true,
    },
    {
      name: 'revision',
      type: 'relationship',
      relationTo: 'listing-revisions',
      index: true,
    },
    {
      name: 'sortOrder',
      type: 'number',
      required: true,
      defaultValue: 0,
    },
    {
      name: 'supersededAt',
      type: 'date',
      index: true,
    },
  ],
}
