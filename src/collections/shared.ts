import type { Field } from 'payload'

export interface DecisionOption {
  label: string
  value: string
}

/**
 * Reusable embedded decision-history array (no standalone audit log per scope).
 */
export function makeDecisionsField(options: DecisionOption[]): Field {
  return {
    name: 'decisions',
    type: 'array',
    fields: [
      {
        name: 'decision',
        type: 'select',
        required: true,
        options,
      },
      {
        name: 'reason',
        type: 'textarea',
        required: true,
      },
      {
        name: 'decidedBy',
        type: 'relationship',
        relationTo: 'users',
        required: true,
      },
      {
        name: 'decidedAt',
        type: 'date',
        required: true,
      },
    ],
  }
}
