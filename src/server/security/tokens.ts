import crypto from 'node:crypto'
import { env } from '../env'

/**
 * Generate a cryptographically random opaque token (256 bits of entropy by default).
 */
export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url')
}

/**
 * Generate a cryptographically random 6-digit OTP code.
 */
export function generateSixDigitOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')
}

/**
 * Derive a keyed HMAC-SHA256 digest for storing session and one-time token hashes.
 * Using HMAC with SESSION_SECRET prevents offline guessing against leaked DB rows.
 */
export function hashSecretToken(rawToken: string, purpose: 'session' | 'ott' = 'ott'): string {
  return crypto
    .createHmac('sha256', env.SESSION_SECRET)
    .update(`${purpose}:${rawToken}`)
    .digest('hex')
}
