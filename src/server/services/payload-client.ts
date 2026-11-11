import configPromise from '@payload-config'
import { createLocalReq, getPayload, type Payload, type PayloadRequest } from 'payload'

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

/**
 * Execute multi-record Payload operations inside a SQLite Drizzle transaction.
 */
export async function withPayloadTransaction<T>(
  payload: Payload,
  fn: (req: PayloadRequest) => Promise<T>,
): Promise<T> {
  const req = await createLocalReq({}, payload)
  const transactionID = await payload.db.beginTransaction()
  if (transactionID) {
    req.transactionID = transactionID
  }

  try {
    const result = await fn(req)
    if (transactionID) {
      await payload.db.commitTransaction(transactionID)
    }
    return result
  } catch (error) {
    if (transactionID) {
      await payload.db.rollbackTransaction(transactionID)
    }
    throw error
  }
}
