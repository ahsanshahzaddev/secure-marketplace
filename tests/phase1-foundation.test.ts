import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

// Load local .env before importing server modules when running via vitest
const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 1 Foundation & Security Primitives', () => {
  let parseEnv: typeof import('@/server/env').parseEnv
  let hashPassword: typeof import('@/server/security/argon2').hashPassword
  let verifyPassword: typeof import('@/server/security/argon2').verifyPassword
  let defaultRateLimitStore: typeof import('@/server/security/rate-limit').defaultRateLimitStore
  let resolvePrivateStoragePath: typeof import('@/server/storage/paths').resolvePrivateStoragePath
  let services: typeof import('@/server/services')
  let payloadConfig: Awaited<typeof import('@payload-config')>['default']
  let restGet: ReturnType<typeof import('@payloadcms/next/routes').REST_GET>
  let restPost: ReturnType<typeof import('@payloadcms/next/routes').REST_POST>

  beforeAll(async () => {
    ;({ parseEnv } = await import('@/server/env'))
    ;({ hashPassword, verifyPassword } = await import('@/server/security/argon2'))
    ;({ defaultRateLimitStore } = await import('@/server/security/rate-limit'))
    ;({ resolvePrivateStoragePath } = await import('@/server/storage/paths'))
    services = await import('@/server/services')
    payloadConfig = (await import('@payload-config')).default
    const { REST_GET, REST_POST } = await import('@payloadcms/next/routes')
    restGet = REST_GET(payloadConfig)
    restPost = REST_POST(payloadConfig)
  })

  it('fails fast when required env variables are missing or invalid', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'file:./data/test.db',
      }),
    ).toThrow(/Invalid environment configuration/)

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'file:./data/test.db',
        PAYLOAD_SECRET: 'too-short',
        SESSION_SECRET: 'a'.repeat(32),
      }),
    ).toThrow(/PAYLOAD_SECRET/)

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'file:./data/test.db',
        PAYLOAD_SECRET: 'a'.repeat(32),
        SESSION_SECRET: 'b'.repeat(32),
        PRIVATE_STORAGE_DIR: './public/uploads',
      }),
    ).toThrow(/PRIVATE_STORAGE_DIR/)

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'file:./data/test.db',
        PAYLOAD_SECRET: 'a'.repeat(32),
        SESSION_SECRET: 'b'.repeat(32),
        ARGON2_MEMORY_COST: '1024',
      }),
    ).toThrow(/ARGON2_MEMORY_COST/)
  })

  it('hashes and verifies passwords with Argon2id using OWASP parameters', async () => {
    const phc = await hashPassword('CorrectHorse!2026')
    expect(phc.startsWith('$argon2id$')).toBe(true)
    expect(await verifyPassword(phc, 'CorrectHorse!2026')).toBe(true)
    expect(await verifyPassword(phc, 'WrongPassword!2026')).toBe(false)
    expect(await verifyPassword('$2b$10$notargon2idhashvalue', 'anything')).toBe(false)
  })

  it('rejects path traversal in private storage key resolution', () => {
    expect(() => resolvePrivateStoragePath('../secret.txt')).toThrow(/Invalid storage key/)
    expect(() => resolvePrivateStoragePath('/etc/passwd')).toThrow(/Invalid storage key/)
    const safePath = resolvePrivateStoragePath('cnic-front-abc123.jpg')
    expect(safePath).toContain(`${path.sep}private-storage${path.sep}cnic-front-abc123.jpg`)
  })

  it('enforces actor authorization guards', () => {
    const anon = services.anonymousActor
    const pendingUser: Actor = {
      kind: 'user',
      userId: 10,
      role: 'USER',
      accountStatus: 'PENDING',
      email: 'pending@example.com',
      displayName: 'Pending',
    }
    const verifiedUser: Actor = {
      kind: 'user',
      userId: 11,
      role: 'USER',
      accountStatus: 'VERIFIED',
      email: 'verified@example.com',
      displayName: 'Verified',
    }
    const suspendedUser: Actor = {
      kind: 'user',
      userId: 12,
      role: 'USER',
      accountStatus: 'SUSPENDED',
      email: 'suspended@example.com',
      displayName: 'Suspended',
    }
    const admin: Actor = {
      kind: 'admin',
      userId: 1,
      role: 'ADMIN',
      accountStatus: 'VERIFIED',
      email: 'admin@example.com',
      displayName: 'Admin',
    }

    expect(() => services.assertAuthenticated(anon)).toThrow(services.AuthError)
    expect(() => services.assertAuthenticated(suspendedUser)).toThrow(services.ForbiddenError)
    expect(() => services.assertVerified(pendingUser)).toThrow(services.ForbiddenError)
    expect(services.assertVerified(verifiedUser).userId).toBe(11)
    expect(() => services.assertAdmin(verifiedUser)).toThrow(services.ForbiddenError)
    expect(services.assertAdmin(admin).userId).toBe(1)
    expect(() => services.assertOwner(verifiedUser, 99)).toThrow(services.ForbiddenError)
    expect(services.assertOwner(verifiedUser, 11).userId).toBe(11)
    expect(services.assertOwner(admin, 99, { allowAdmin: true }).userId).toBe(1)
  })

  it('maps service and unknown errors to safe HTTP responses without leaking internals', () => {
    const safeInternal = services.toSafeHttpError(new Error('SQLITE_ERROR: secret table dump'))
    expect(safeInternal.status).toBe(500)
    expect(safeInternal.body.error.message).toBe('An unexpected error occurred.')
    expect(JSON.stringify(safeInternal)).not.toContain('SQLITE_ERROR')

    const safeRate = services.toSafeHttpError(new services.RateLimitError(42))
    expect(safeRate.status).toBe(429)
    expect(safeRate.headers?.['Retry-After']).toBe('42')
  })

  it('enforces rate limit window via RateLimitStore interface', async () => {
    const key = `test-rl-${Date.now()}`
    const policy = { limit: 2, windowMs: 60_000 }
    const r1 = await defaultRateLimitStore.consume(key, policy, 1000)
    const r2 = await defaultRateLimitStore.consume(key, policy, 1001)
    const r3 = await defaultRateLimitStore.consume(key, policy, 1002)
    expect(r1.allowed).toBe(true)
    expect(r2.allowed).toBe(true)
    expect(r3.allowed).toBe(false)
    expect(r3.retryAfterSeconds).toBeGreaterThan(0)
  })

  it('disables GraphQL, local strategy, and denies Payload REST API access by default', async () => {
    const config = await payloadConfig
    expect(config.graphQL?.disable).toBe(true)

    const usersCollection = config.collections.find((c) => c.slug === 'users')
    expect(usersCollection?.auth?.disableLocalStrategy).toBe(true)

    for (const slug of ['users', 'sessions', 'listings', 'categories', 'stored-files']) {
      const req = new Request(`http://localhost:3000/api/${slug}`, { method: 'GET' })
      const res = await restGet(req, { params: Promise.resolve({ slug: [slug] }) })
      expect(res.status).toBe(403)
    }

    const loginReq = new Request('http://localhost:3000/api/users/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@securemarket.local', password: 'anything' }),
    })
    const loginRes = await restPost(loginReq, { params: Promise.resolve({ slug: ['users', 'login'] }) })
    expect([400, 403, 404, 405]).toContain(loginRes.status)
  })
})
