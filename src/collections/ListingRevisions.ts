import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'
import { makeDecisionsField } from './shared'

export const ListingRevisions: CollectionConfig = {
  slug: 'listing-revisions',
  access: defaultDenyCollectionAccess,
  indexes: [{ fields: ['listing', 'status'] }],
  fields: [
    {
      name: 'listing',
      type: 'relationship',
      relationTo: 'listings',
      required: true,
      index: true,
    },
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      required: true,
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
      required: true,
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
      name: 'proposedPhotoIds',
      type: 'json',
    },
    {
      name: 'proposedEvidenceIds',
      type: 'json',
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'PENDING',
      index: true,
      options: [
        { label: 'Pending', value: 'PENDING' },
        { label: 'Under Review', value: 'UNDER_REVIEW' },
        { label: 'Approved', value: 'APPROVED' },
        { label: 'Rejected', value: 'REJECTED' },
        { label: 'Withdrawn', value: 'WITHDRAWN' },
      ],
    },
    makeDecisionsField([
      { label: 'Under Review', value: 'UNDER_REVIEW' },
      { label: 'Approved', value: 'APPROVED' },
      { label: 'Rejected', value: 'REJECTED' },
      { label: 'More Info Required', value: 'MORE_INFO_REQUIRED' },
    ]),
    {
      name: 'reason',
      type: 'textarea',
    },
  ],
}
