import configPromise from '@payload-config'
import { getPayload, type Payload } from 'payload'

/**
 * Single authorized gateway to Payload CMS.
 * No code outside src/server/services/* may import getPayload or touch Payload directly.
 */
let cachedPayload: Promise<Payload> | null = null

export async function getPayloadClient(): Promise<Payload> {
  if (!cachedPayload) {
    cachedPayload = getPayload({ config: configPromise })
  }
  return cachedPayload
}
