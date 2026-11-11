import type { CollectionConfig } from 'payload'
import { defaultDenyCollectionAccess } from './access'

export const Categories: CollectionConfig = {
  slug: 'categories',
  access: defaultDenyCollectionAccess,
  admin: {
    useAsTitle: 'name',
  },
  indexes: [{ fields: ['isActive', 'name'] }],
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'normalizedName',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'isActive',
      type: 'checkbox',
      required: true,
      defaultValue: true,
      index: true,
    },
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
    },
  ],
}
