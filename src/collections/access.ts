import type { Access, CollectionConfig } from 'payload'

/**
 * Default-deny access rule applied to every collection's REST/GraphQL/client surface.
 * All application operations execute on the server through src/server/services/*
 * which performs explicit Zod validation and actor authorization.
 */
export const denyAll: Access = () => false
export const denyAllBoolean = (): boolean => false

export const defaultDenyCollectionAccess: NonNullable<CollectionConfig['access']> = {
  create: denyAll,
  read: denyAll,
  update: denyAll,
  delete: denyAll,
}

export const defaultDenyAuthAccess: NonNullable<CollectionConfig['access']> = {
  ...defaultDenyCollectionAccess,
  admin: denyAllBoolean,
  unlock: denyAll,
}
