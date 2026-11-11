import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'
import { makeDecisionsField } from './shared'

export const VerificationApplications: CollectionConfig = {
  slug: 'verification-applications',
  access: defaultDenyCollectionAccess,
  indexes: [
    { fields: ['status', 'submittedAt'] },
    { fields: ['user', 'attemptNumber'] },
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
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'SUBMITTED',
      index: true,
      options: [
        { label: 'Submitted', value: 'SUBMITTED' },
        { label: 'Under Review', value: 'UNDER_REVIEW' },
        { label: 'More Info Required', value: 'MORE_INFO_REQUIRED' },
        { label: 'Approved', value: 'APPROVED' },
        { label: 'Rejected', value: 'REJECTED' },
      ],
    },
    {
      name: 'cnicNumber',
      type: 'text',
      required: true,
      index: true,
    },
    {
      name: 'dateOfBirth',
      type: 'date',
      required: true,
    },
    {
      name: 'address',
      type: 'textarea',
      required: true,
    },
    {
      name: 'city',
      type: 'text',
    },
    {
      name: 'preCheckResult',
      type: 'json',
    },
    {
      name: 'infoRequestMessage',
      type: 'textarea',
    },
    {
      name: 'submittedAt',
      type: 'date',
      required: true,
      index: true,
    },
    {
      name: 'attemptNumber',
      type: 'number',
      required: true,
      defaultValue: 1,
      min: 1,
    },
    makeDecisionsField([
      { label: 'Under Review', value: 'UNDER_REVIEW' },
      { label: 'Approved', value: 'APPROVED' },
      { label: 'Rejected', value: 'REJECTED' },
      { label: 'More Info Required', value: 'MORE_INFO_REQUIRED' },
    ]),
  ],
}
