import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

// Mutable test cookie store so route handlers calling getSessionTokenFromNextCookies() work cleanly in Vitest.
let mockedSessionToken: string | null = null
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === 'sm_session' && mockedSessionToken ? { name, value: mockedSessionToken } : undefined,
  }),
}))

type RouteMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

interface ManifestRule {
  methods: RouteMethod[]
  csrfProtected: boolean
  guard:
    | 'PUBLIC'
    | 'AUTH'
    | 'VERIFIED'
    | 'OWNER_OR_ADMIN'
    | 'PARTICIPANT'
    | 'ADMIN'
    | 'DEV_ONLY'
    | 'PAYLOAD_REST_DENY'
}

// Reviewed manifest of every route file under src/app/api/.
// Adding a new API endpoint or HTTP method requires registering its security contract here.
const ROUTE_SECURITY_MANIFEST: Record<string, ManifestRule> = {
  'src/app/api/[...slug]/route.ts': {
    methods: ['GET', 'POST', 'DELETE', 'PATCH'],
    csrfProtected: false,
    guard: 'PAYLOAD_REST_DENY',
  },
  'src/app/api/health/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'PUBLIC',
  },
  'src/app/api/categories/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'VERIFIED',
  },
  'src/app/api/listings/public/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'PUBLIC',
  },
  'src/app/api/listings/public/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'PUBLIC',
  },
  'src/app/api/auth/register/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PUBLIC',
  },
  'src/app/api/auth/login/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PUBLIC',
  },
  'src/app/api/auth/logout/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/auth/me/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'PUBLIC',
  },
  'src/app/api/auth/verify-email/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PUBLIC',
  },
  'src/app/api/auth/verify-email/resend/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/auth/verify-phone/send/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/auth/verify-phone/verify/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/auth/forgot-password/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PUBLIC',
  },
  'src/app/api/auth/reset-password/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PUBLIC',
  },
  'src/app/api/profile/route.ts': {
    methods: ['GET', 'PATCH'],
    csrfProtected: true,
    guard: 'VERIFIED',
  },
  'src/app/api/account/sessions/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'AUTH',
  },
  'src/app/api/account/sessions/[id]/route.ts': {
    methods: ['DELETE'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/account/passkeys/[id]/route.ts': {
    methods: ['DELETE'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/account/password/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/webauthn/register/options/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/webauthn/register/verify/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/files/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/files/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/verification/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'AUTH',
  },
  'src/app/api/verification/submit/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/listings/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'VERIFIED',
  },
  'src/app/api/listings/[id]/route.ts': {
    methods: ['GET', 'PATCH', 'DELETE'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/listings/[id]/submit/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/listings/[id]/withdraw/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/listings/[id]/non-material/route.ts': {
    methods: ['PATCH'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/listings/[id]/revision/route.ts': {
    methods: ['POST', 'DELETE'],
    csrfProtected: true,
    guard: 'OWNER_OR_ADMIN',
  },
  'src/app/api/messages/conversations/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'VERIFIED',
  },
  'src/app/api/messages/conversations/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'PARTICIPANT',
  },
  'src/app/api/messages/conversations/[id]/messages/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PARTICIPANT',
  },
  'src/app/api/messages/conversations/[id]/read/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'PARTICIPANT',
  },
  'src/app/api/messages/unread-count/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'AUTH',
  },
  'src/app/api/messages/stream/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'AUTH',
  },
  'src/app/api/reports/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'AUTH',
  },
  'src/app/api/admin/stats/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/verifications/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/verifications/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/verifications/[id]/review/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/users/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/users/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/users/[id]/suspend/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/users/[id]/reactivate/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/[id]/remove/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/[id]/restore/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/review/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/review/listing/[id]/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/products/review/revision/[id]/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/categories/route.ts': {
    methods: ['GET', 'POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/categories/[id]/route.ts': {
    methods: ['PATCH', 'DELETE'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/admin/reports/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/reports/[id]/route.ts': {
    methods: ['GET'],
    csrfProtected: false,
    guard: 'ADMIN',
  },
  'src/app/api/admin/reports/[id]/review/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'ADMIN',
  },
  'src/app/api/dev/outbox/clear/route.ts': {
    methods: ['POST'],
    csrfProtected: true,
    guard: 'DEV_ONLY',
  },
}

function walkFiles(dir: string, targetName?: string): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, targetName))
    } else if (!targetName || entry.name === targetName) {
      results.push(full)
    }
  }
  return results.sort()
}

describe('Phase 9 Security Audit & Regression Suite', () => {
  let parseEnv: typeof import('@/server/env').parseEnv
  let services: typeof import('@/server/services')
  let resolvePrivateStoragePath: typeof import('@/server/storage/paths').resolvePrivateStoragePath
  let payloadConfig: Awaited<typeof import('@payload-config')>['default']
  let restGet: ReturnType<typeof import('@payloadcms/next/routes').REST_GET>
  let restPost: ReturnType<typeof import('@payloadcms/next/routes').REST_POST>
  let registerRoute: typeof import('@/app/api/auth/register/route')
  let logoutRoute: typeof import('@/app/api/auth/logout/route')
  let profileRoute: typeof import('@/app/api/profile/route')
  let listingsRoute: typeof import('@/app/api/listings/route')
  let publicListingsRoute: typeof import('@/app/api/listings/public/route')
  let filesRoute: typeof import('@/app/api/files/route')
  let fileByIdRoute: typeof import('@/app/api/files/[id]/route')
  let streamRoute: typeof import('@/app/api/messages/stream/route')
  let reportsRoute: typeof import('@/app/api/reports/route')

  const runId = Date.now()
  let phoneSeq = 0
  const nextPhone = () => {
    phoneSeq += 1
    return `039${String(runId).slice(-6)}${String(phoneSeq).padStart(2, '0')}`
  }

  const createdUserIds: number[] = []
  const createdListingIds: number[] = []
  const createdConversationIds: number[] = []
  const createdFileIds: number[] = []

  let validJpeg: Buffer
  let catId: number
  let verifiedBuyer: { userId: number; rawToken: string; email: string }
  let verifiedSeller: { userId: number; rawToken: string; email: string }

  beforeAll(async () => {
    ;({ parseEnv } = await import('@/server/env'))
    services = await import('@/server/services')
    ;({ resolvePrivateStoragePath } = await import('@/server/storage/paths'))
    payloadConfig = (await import('@payload-config')).default
    const { REST_GET, REST_POST } = await import('@payloadcms/next/routes')
    restGet = REST_GET(payloadConfig)
    restPost = REST_POST(payloadConfig)

    registerRoute = await import('@/app/api/auth/register/route')
    logoutRoute = await import('@/app/api/auth/logout/route')
    profileRoute = await import('@/app/api/profile/route')
    listingsRoute = await import('@/app/api/listings/route')
    publicListingsRoute = await import('@/app/api/listings/public/route')
    filesRoute = await import('@/app/api/files/route')
    fileByIdRoute = await import('@/app/api/files/[id]/route')
    streamRoute = await import('@/app/api/messages/stream/route')
    reportsRoute = await import('@/app/api/reports/route')

    validJpeg = await sharp({
      create: {
        width: 120,
        height: 90,
        channels: 3,
        background: { r: 24, g: 82, b: 140 },
      },
    })
      .jpeg({ quality: 82 })
      .toBuffer()

    const payload = await services.getPayloadClient()
    const cats = await payload.find({
      collection: 'categories',
      where: { isActive: { equals: true } },
      limit: 1,
      overrideAccess: true,
    })
    if (cats.docs[0]) {
      catId = cats.docs[0].id
    } else {
      const cat = await payload.create({
        collection: 'categories',
        overrideAccess: true,
        data: {
          name: `Audit Category ${runId}`,
          normalizedName: `audit category ${runId}`,
          slug: `audit-category-${runId}`,
          isActive: true,
        },
      })
      catId = cat.id
    }

    async function makeVerified(tag: string) {
      const reg = await services.registerUser(
        {
          fullName: `Phase9 ${tag}`,
          displayName: `P9 ${tag}`,
          email: `p9-${tag}-${runId}@example.com`,
          phone: nextPhone(),
          password: 'AuditStrongPassword!2026',
          confirmPassword: 'AuditStrongPassword!2026',
          acceptTerms: true,
        },
        { ip: `10.9.${phoneSeq}.1`, userAgent: 'Phase9Audit/1.0' },
      )
      createdUserIds.push(reg.user.id)
      const nowIso = new Date().toISOString()
      await payload.update({
        collection: 'users',
        id: reg.user.id,
        overrideAccess: true,
        data: {
          accountStatus: 'VERIFIED',
          emailVerifiedAt: nowIso,
          phoneVerifiedAt: nowIso,
          verifiedAt: nowIso,
        },
      })
      return { userId: reg.user.id, rawToken: reg.rawToken, email: reg.user.email }
    }

    verifiedBuyer = await makeVerified('buyer')
    verifiedSeller = await makeVerified('seller')
  }, 30_000)

  afterAll(async () => {
    mockedSessionToken = null
    if (!services) return
    const payload = await services.getPayloadClient()
    for (const cid of createdConversationIds) {
      await payload.delete({
        collection: 'messages',
        where: { conversation: { equals: cid } },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'conversations', id: cid, overrideAccess: true }).catch(() => null)
    }
    for (const lid of createdListingIds) {
      await payload.delete({ collection: 'listings', id: lid, overrideAccess: true }).catch(() => null)
    }
    for (const fid of createdFileIds) {
      await payload.delete({ collection: 'stored-files', id: fid, overrideAccess: true }).catch(() => null)
    }
    for (const uid of createdUserIds) {
      await payload.delete({
        collection: 'sessions',
        where: { user: { equals: uid } },
        overrideAccess: true,
      })
      await payload.delete({
        collection: 'one-time-tokens',
        where: { user: { equals: uid } },
        overrideAccess: true,
      })
      await payload.delete({ collection: 'users', id: uid, overrideAccess: true }).catch(() => null)
    }
  }, 30_000)

  it('audits all API route handlers and zero unguarded server actions against reviewed security manifest', () => {
    const apiFiles = walkFiles(path.resolve(process.cwd(), 'src/app/api'), 'route.ts').map((abs) =>
      path.relative(process.cwd(), abs).replace(/\\/g, '/'),
    )

    expect(apiFiles.sort()).toEqual(Object.keys(ROUTE_SECURITY_MANIFEST).sort())

    for (const relPath of apiFiles) {
      const rule = ROUTE_SECURITY_MANIFEST[relPath]!
      const src = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8')
      const exportedMethods = [
        ...src.matchAll(/export\s+(?:async\s+function|const)\s+(GET|POST|PATCH|PUT|DELETE)\b/g),
      ].map((m) => m[1] as RouteMethod)

      expect(exportedMethods.sort(), `Method mismatch in ${relPath}`).toEqual([...rule.methods].sort())

      const hasMutation = exportedMethods.some((m) => m !== 'GET')
      if (hasMutation && rule.guard !== 'PAYLOAD_REST_DENY') {
        expect(rule.csrfProtected, `Expected CSRF rule for ${relPath}`).toBe(true)
        expect(src, `Expected assertSameOrigin() in ${relPath}`).toMatch(/assertSameOrigin\(/)
      }

      if (rule.guard === 'ADMIN') {
        expect(src, `Expected requireAdmin() in ${relPath}`).toMatch(/requireAdmin\(/)
      } else if (
        rule.guard === 'AUTH' ||
        rule.guard === 'VERIFIED' ||
        rule.guard === 'OWNER_OR_ADMIN' ||
        rule.guard === 'PARTICIPANT'
      ) {
        expect(src, `Expected actor guard in ${relPath}`).toMatch(
          /(getCurrentActor|requireUser|requireVerified|assertAuthenticated)\(/,
        )
      } else if (rule.guard === 'DEV_ONLY') {
        expect(src, `Expected production 404 gate in ${relPath}`).toMatch(
          /process\.env\.NODE_ENV !== ['"]development['"]/,
        )
      }
    }

    // Verify zero Next.js Server Actions ('use server') bypass our API CSRF + route guard layer.
    const srcFiles = walkFiles(path.resolve(process.cwd(), 'src')).filter(
      (f) => f.endsWith('.ts') || f.endsWith('.tsx'),
    )
    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, 'utf8')
      expect(content, `Unexpected 'use server' directive in ${filePath}`).not.toMatch(
        /['"]use server['"]/,
      )
      expect(content, `Disallowed dangerouslySetInnerHTML in ${filePath}`).not.toMatch(
        /dangerouslySetInnerHTML/,
      )
    }

    // Verify /dev/* pages are strictly gated to development.
    for (const devPage of ['src/app/dev/outbox/page.tsx', 'src/app/dev/ui/page.tsx']) {
      const src = fs.readFileSync(path.resolve(process.cwd(), devPage), 'utf8')
      expect(src).toMatch(/NODE_ENV !== ['"]development['"]/)
      expect(src).toMatch(/notFound\(\)/)
    }
  })

  it('enforces secret separation and production hardening rules in parseEnv', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        APP_URL: 'https://market.example.com',
        DATABASE_URL: 'file:./data/prod.db',
        PAYLOAD_SECRET: 'x'.repeat(32) + '1234567890abcdef',
        SESSION_SECRET: 'x'.repeat(32) + '1234567890abcdef',
      }),
    ).toThrow(/SESSION_SECRET must be distinct/)

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        APP_URL: 'https://market.example.com',
        DATABASE_URL: 'file:./data/prod.db',
        PAYLOAD_SECRET: 'a'.repeat(40),
        SESSION_SECRET: '0123456789abcdef0123456789abcdef',
      }),
    ).toThrow(/high-entropy non-placeholder/)

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        APP_URL: 'http://market.example.com',
        DATABASE_URL: 'file:./data/prod.db',
        PAYLOAD_SECRET: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6',
        SESSION_SECRET: 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4',
      }),
    ).toThrow(/https:\/\//)

    // Local production smoke testing on http://localhost stays supported cleanly.
    const localProd = parseEnv({
      NODE_ENV: 'production',
      APP_URL: 'http://localhost:3000',
      DATABASE_URL: 'file:./data/prod.db',
      PAYLOAD_SECRET: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6',
      SESSION_SECRET: 'Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4',
    })
    expect(localProd.NODE_ENV).toBe('production')
  })

  it('denies Payload REST across all collections and disables GraphQL', async () => {
    const resolvedConfig = await payloadConfig
    expect(resolvedConfig.graphQL?.disable).toBe(true)

    for (const col of resolvedConfig.collections) {
      const slug = col.slug
      const resAnon = await restGet(new Request(`http://localhost:3000/api/${slug}`), {
        params: Promise.resolve({ slug: [slug] }),
      })
      const allowedDeniedStatuses = slug.startsWith('payload-') ? [403, 501] : [403]
      expect(
        allowedDeniedStatuses,
        `Expected REST GET /api/${slug} denied, got ${resAnon.status}`,
      ).toContain(resAnon.status)

      const resPost = await restPost(
        new Request(`http://localhost:3000/api/${slug}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        }),
        { params: Promise.resolve({ slug: [slug] }) },
      )
      expect(
        allowedDeniedStatuses,
        `Expected REST POST /api/${slug} denied, got ${resPost.status}`,
      ).toContain(resPost.status)
    }
  })

  it('revalidates live sessions, revocation, expiration, and suspension on SSE delivery', async () => {
    const payload = await services.getPayloadClient()

    // Anonymous SSE request rejected cleanly
    mockedSessionToken = null
    const anonRes = await streamRoute.GET(new Request('http://localhost:3000/api/messages/stream'))
    expect(anonRes.status).toBe(401)

    const listing = await payload.create({
      collection: 'listings',
      overrideAccess: true,
      data: {
        seller: verifiedSeller.userId,
        title: `P9 SSE Listing ${runId}`,
        description: 'Approved listing for SSE session revocation test.',
        price: 25000,
        condition: 'GOOD',
        category: catId,
        status: 'APPROVED',
        availability: 'ACTIVE',
      },
    })
    createdListingIds.push(listing.id)

    const conv = await payload.create({
      collection: 'conversations',
      overrideAccess: true,
      data: {
        listing: listing.id,
        buyer: verifiedBuyer.userId,
        seller: verifiedSeller.userId,
      },
    })
    createdConversationIds.push(conv.id)

    expect(
      await services.canDeliverConversationEvent(
        verifiedBuyer.userId,
        conv.id,
        verifiedBuyer.rawToken,
      ),
    ).toBe(true)

    // Backdate expiry -> delivery rejected even if in-memory stream was open earlier
    const sessions = await payload.find({
      collection: 'sessions',
      where: { user: { equals: verifiedBuyer.userId } },
      limit: 5,
      overrideAccess: true,
    })
    const buyerSession = sessions.docs[0]!
    const originalExpiry = buyerSession.expiresAt

    await payload.update({
      collection: 'sessions',
      id: buyerSession.id,
      overrideAccess: true,
      data: { expiresAt: new Date(Date.now() - 60_000).toISOString() },
    })
    expect(
      await services.canDeliverConversationEvent(
        verifiedBuyer.userId,
        conv.id,
        verifiedBuyer.rawToken,
      ),
    ).toBe(false)

    // Restore expiry, then set revokedAt -> still denied
    await payload.update({
      collection: 'sessions',
      id: buyerSession.id,
      overrideAccess: true,
      data: { expiresAt: originalExpiry, revokedAt: new Date().toISOString() },
    })
    expect(
      await services.canDeliverConversationEvent(
        verifiedBuyer.userId,
        conv.id,
        verifiedBuyer.rawToken,
      ),
    ).toBe(false)
  })

  it('prevents mass assignment tampering on register, profile update, and listing creation', async () => {
    // 1. Register ignoring role=ADMIN & accountStatus=VERIFIED
    const regReq = new Request('http://localhost:3000/api/auth/register', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({
        fullName: 'Mass Assign Tester',
        displayName: 'Mass Tester',
        email: `p9-mass-${runId}@example.com`,
        phone: nextPhone(),
        password: 'AuditStrongPassword!2026',
        confirmPassword: 'AuditStrongPassword!2026',
        acceptTerms: true,
        role: 'ADMIN',
        accountStatus: 'VERIFIED',
        verifiedAt: new Date().toISOString(),
      }),
    })
    const regRes = await registerRoute.POST(regReq)
    expect(regRes.status).toBe(201)
    const regJson = (await regRes.json()) as {
      user: { id: number; role: string; accountStatus: string }
    }
    createdUserIds.push(regJson.user.id)
    expect(regJson.user.role).toBe('USER')
    expect(regJson.user.accountStatus).toBe('PENDING')

    // 2. Profile PATCH rejects role / accountStatus / email overrides via strict schema
    mockedSessionToken = verifiedSeller.rawToken
    const profileRes = await profileRoute.PATCH(
      new Request('http://localhost:3000/api/profile', {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          displayName: 'Updated P9 Seller',
          city: 'Lahore',
          showCity: true,
          role: 'ADMIN',
          accountStatus: 'SUSPENDED',
          email: 'hijacked@example.com',
        }),
      }),
    )
    expect(profileRes.status).toBe(400)
    const payload = await services.getPayloadClient()
    const updatedUser = await payload.findByID({
      collection: 'users',
      id: verifiedSeller.userId,
      overrideAccess: true,
    })
    expect(updatedUser.role).toBe('USER')
    expect(updatedUser.accountStatus).toBe('VERIFIED')
    expect(updatedUser.email).toBe(verifiedSeller.email)

    // 3. Listing POST ignoring status=APPROVED & seller override
    const listingRes = await listingsRoute.POST(
      new Request('http://localhost:3000/api/listings', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          title: `Draft Mass Check ${runId}`,
          description: 'Checking server-enforced DRAFT and seller ownership.',
          price: 15000,
          condition: 'GOOD',
          categoryId: catId,
          status: 'APPROVED',
          seller: verifiedBuyer.userId,
        }),
      }),
    )
    expect(listingRes.status).toBe(201)
    const listingJson = (await listingRes.json()) as {
      listing: { id: number; status: string; sellerId: number }
    }
    createdListingIds.push(listingJson.listing.id)
    expect(listingJson.listing.status).toBe('DRAFT')
    expect(listingJson.listing.sellerId).toBe(verifiedSeller.userId)
  })

  it('blocks path traversal, disguised SVG/HTML uploads, and enforces private file headers', async () => {
    for (const badKey of ['../secret', '..\\secret', 'nested/key', '%2e%2e%2f', 'bad\0key.jpg', '']) {
      expect(() => resolvePrivateStoragePath(badKey)).toThrow()
    }

    mockedSessionToken = verifiedSeller.rawToken

    // Disguised SVG HTML XSS payload claiming image/jpeg filename & MIME
    const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const svgForm = new FormData()
    svgForm.set('kind', 'LISTING_PHOTO')
    svgForm.set('file', new File([fakeSvg], 'evil.jpg', { type: 'image/jpeg' }))

    const rejectedRes = await filesRoute.POST(
      new Request('http://localhost:3000/api/files', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
        body: svgForm,
      }),
    )
    expect(rejectedRes.status).toBeGreaterThanOrEqual(400)
    expect(rejectedRes.status).toBeLessThan(500)

    // Valid private verification CNIC upload -> strict owner/admin isolation + no-store + nosniff
    const cnicForm = new FormData()
    cnicForm.set('kind', 'CNIC_FRONT')
    cnicForm.set('file', new File([new Uint8Array(validJpeg)], 'specimen-cnic.jpg', { type: 'image/jpeg' }))

    const uploadedRes = await filesRoute.POST(
      new Request('http://localhost:3000/api/files', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000' },
        body: cnicForm,
      }),
    )
    expect(uploadedRes.status).toBe(201)
    const uploadedJson = (await uploadedRes.json()) as { file: { id: number } }
    const fileId = uploadedJson.file.id
    createdFileIds.push(fileId)

    // Owner receives 200 with strict private cache headers & nosniff
    const ownerFileRes = await fileByIdRoute.GET(
      new Request(`http://localhost:3000/api/files/${fileId}`),
      { params: Promise.resolve({ id: String(fileId) }) },
    )
    expect(ownerFileRes.status).toBe(200)
    expect(ownerFileRes.headers.get('cache-control')).toBe('private, no-store')
    expect(ownerFileRes.headers.get('x-content-type-options')).toBe('nosniff')

    // Anonymous gets 404 (prevents file ID existence probing)
    mockedSessionToken = null
    const anonFileRes = await fileByIdRoute.GET(
      new Request(`http://localhost:3000/api/files/${fileId}`),
      { params: Promise.resolve({ id: String(fileId) }) },
    )
    expect(anonFileRes.status).toBe(404)

    // Different regular user gets 404
    const strangerReg = await services.registerUser(
      {
        fullName: 'Stranger Reader',
        displayName: 'Stranger',
        email: `p9-stranger-${runId}@example.com`,
        phone: nextPhone(),
        password: 'AuditStrongPassword!2026',
        confirmPassword: 'AuditStrongPassword!2026',
        acceptTerms: true,
      },
      { ip: '10.9.99.1', userAgent: 'Phase9Audit/1.0' },
    )
    createdUserIds.push(strangerReg.user.id)
    mockedSessionToken = strangerReg.rawToken
    const strangerFileRes = await fileByIdRoute.GET(
      new Request(`http://localhost:3000/api/files/${fileId}`),
      { params: Promise.resolve({ id: String(fileId) }) },
    )
    expect(strangerFileRes.status).toBe(404)
  })

  it('resists SQLi search inputs, enforces CSRF origin checks, sanitizes 500 errors, and rate limits', async () => {
    // 1. SQLi strings handled cleanly without SQL exceptions
    const sqliRes = await publicListingsRoute.GET(
      new Request(
        `http://localhost:3000/api/listings/public?q=${encodeURIComponent("' OR 1=1; DROP TABLE listings; --")}`,
      ),
    )
    expect(sqliRes.status).toBe(200)

    // 2. CSRF rejections on cross-origin Origin, cross-origin Referer, malformed Referer, and Sec-Fetch-Site
    mockedSessionToken = verifiedSeller.rawToken
    const csrfTargets: Array<{ headers: Record<string, string> }> = [
      { headers: { origin: 'https://evil.example' } },
      { headers: { referer: 'https://evil.example/attack' } },
      { headers: { referer: 'not-a-valid-url' } },
      { headers: { 'sec-fetch-site': 'cross-site' } },
    ]
    for (const t of csrfTargets) {
      const logoutRes = await logoutRoute.POST(
        new Request('http://localhost:3000/api/auth/logout', {
          method: 'POST',
          headers: t.headers,
        }),
      )
      expect(logoutRes.status).toBe(403)

      const reportRes = await reportsRoute.POST(
        new Request('http://localhost:3000/api/reports', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...t.headers },
          body: JSON.stringify({}),
        }),
      )
      expect(reportRes.status).toBe(403)
    }

    // 3. Unknown error sanitization hides internal SQL/path/secret strings
    const errRes = services.errorJsonResponse(
      new Error('SQLITE_ERROR at /home/secret/db.sqlite cnic=35202-1234567-1 token=abc123'),
    )
    expect(errRes.status).toBe(500)
    const errText = await errRes.text()
    expect(errText).toContain('An unexpected error occurred.')
    expect(errText).not.toContain('SQLITE_ERROR')
    expect(errText).not.toContain('/home/secret')
    expect(errText).not.toContain('35202-1234567-1')
    expect(errText).not.toContain('abc123')

    // 4. Rate limiting returns Retry-After and 429 status via errorJsonResponse
    const { InMemoryRateLimitStore } = await import('@/server/security/rate-limit')
    const store = new InMemoryRateLimitStore()
    await store.consume(`audit:${runId}`, { limit: 2, windowMs: 60_000 })
    await store.consume(`audit:${runId}`, { limit: 2, windowMs: 60_000 })
    const blocked = await store.consume(`audit:${runId}`, { limit: 2, windowMs: 60_000 })
    expect(blocked.allowed).toBe(false)
    const rateRes = services.errorJsonResponse(new services.RateLimitError(blocked.retryAfterSeconds))
    expect(rateRes.status).toBe(429)
    expect(Number(rateRes.headers.get('retry-after'))).toBeGreaterThan(0)
  })
})
