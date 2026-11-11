import { type Algorithm, hash, verify } from '@node-rs/argon2'
import { env } from '../env'

// @node-rs/argon2 declares Algorithm as an ambient const enum (incompatible with isolatedModules).
const ARGON2ID_ALGORITHM = 2 as Algorithm

export interface Argon2Options {
  memoryCost: number
  timeCost: number
  parallelism: number
}

function getArgon2Config(overrides?: Partial<Argon2Options>): Argon2Options {
  return {
    memoryCost: overrides?.memoryCost ?? env.ARGON2_MEMORY_COST,
    timeCost: overrides?.timeCost ?? env.ARGON2_TIME_COST,
    parallelism: overrides?.parallelism ?? env.ARGON2_PARALLELISM,
  }
}

/**
 * Hash a plaintext password using Argon2id with OWASP-compliant parameters.
 */
export async function hashPassword(
  plaintext: string,
  overrides?: Partial<Argon2Options>,
): Promise<string> {
  if (!plaintext) {
    throw new Error('Password cannot be empty')
  }
  const config = getArgon2Config(overrides)
  return hash(plaintext, {
    algorithm: ARGON2ID_ALGORITHM,
    memoryCost: config.memoryCost,
    timeCost: config.timeCost,
    parallelism: config.parallelism,
  })
}

/**
 * Verify a plaintext password against a stored Argon2id PHC string.
 */
export async function verifyPassword(storedHash: string, plaintext: string): Promise<boolean> {
  if (!storedHash || !plaintext) {
    return false
  }
  if (!storedHash.startsWith('$argon2id$')) {
    return false
  }
  try {
    return await verify(storedHash, plaintext)
  } catch {
    return false
  }
}
