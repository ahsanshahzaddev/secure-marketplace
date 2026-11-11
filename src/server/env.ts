import path from 'node:path'
import { z } from 'zod'

/**
 * OWASP minimum Argon2id parameters (19 MiB memory, 2 iterations, 1 thread).
 * Configurable via environment variables so deployments can tune upward.
 */
export const OWASP_MIN_ARGON2_MEMORY_COST = 19456
export const OWASP_MIN_ARGON2_TIME_COST = 2
export const OWASP_MIN_ARGON2_PARALLELISM = 1

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.string().url('APP_URL must be a valid URL').default('http://localhost:3000'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (val) => val.startsWith('file:') || val.startsWith('libsql:'),
      'DATABASE_URL must start with file: or libsql:',
    ),
  PAYLOAD_SECRET: z
    .string()
    .min(32, 'PAYLOAD_SECRET must be at least 32 characters long'),
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters long'),
  ARGON2_MEMORY_COST: z.coerce
    .number()
    .int()
    .min(
      OWASP_MIN_ARGON2_MEMORY_COST,
      `ARGON2_MEMORY_COST must be >= ${OWASP_MIN_ARGON2_MEMORY_COST} KiB (OWASP minimum)`,
    )
    .default(OWASP_MIN_ARGON2_MEMORY_COST),
  ARGON2_TIME_COST: z.coerce
    .number()
    .int()
    .min(
      OWASP_MIN_ARGON2_TIME_COST,
      `ARGON2_TIME_COST must be >= ${OWASP_MIN_ARGON2_TIME_COST} (OWASP minimum)`,
    )
    .default(OWASP_MIN_ARGON2_TIME_COST),
  ARGON2_PARALLELISM: z.coerce
    .number()
    .int()
    .min(
      OWASP_MIN_ARGON2_PARALLELISM,
      `ARGON2_PARALLELISM must be >= ${OWASP_MIN_ARGON2_PARALLELISM}`,
    )
    .default(OWASP_MIN_ARGON2_PARALLELISM),
  PRIVATE_STORAGE_DIR: z
    .string()
    .min(1, 'PRIVATE_STORAGE_DIR is required')
    .refine((val) => {
      const resolved = path.resolve(/*turbopackIgnore: true*/ process.cwd(), val)
      const publicDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), 'public')
      return resolved !== publicDir && !resolved.startsWith(`${publicDir}${path.sep}`)
    }, 'PRIVATE_STORAGE_DIR must not resolve inside public/')
    .default('./private-storage'),
  SEED_ADMIN_EMAIL: z.string().email().optional().or(z.literal('')),
  SEED_ADMIN_PASSWORD: z.string().optional(),
  SEED_ADMIN_FULL_NAME: z.string().optional(),
  SEED_ADMIN_PHONE: z.string().optional(),
})

export type AppEnv = z.infer<typeof envSchema>

/**
 * Pure parser exposed for deterministic testing of fail-fast env validation.
 */
export function parseEnv(rawEnv: NodeJS.ProcessEnv): AppEnv {
  const result = envSchema.safeParse(rawEnv)
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n')
    throw new Error(`Invalid environment configuration:\n${issues}`)
  }
  return result.data
}

/**
 * Validated application environment. Fails fast on module load when invalid.
 */
export const env: AppEnv = parseEnv(process.env)
