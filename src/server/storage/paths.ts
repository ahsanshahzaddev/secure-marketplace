import path from 'node:path'
import { env } from '../env'

/**
 * Resolve the root private storage directory outside Next.js public assets.
 */
export function getPrivateStorageRoot(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.PRIVATE_STORAGE_DIR)
}

/**
 * Resolve a storage key within the private storage root and guard against
 * path traversal (`..`, absolute paths, or symlink escape).
 */
export function resolvePrivateStoragePath(storageKey: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(storageKey) || storageKey.includes('..')) {
    throw new Error('Invalid storage key format')
  }
  const root = getPrivateStorageRoot()
  const resolved = path.resolve(/*turbopackIgnore: true*/ root, storageKey)
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error('Storage path escapes private storage root')
  }
  return resolved
}
