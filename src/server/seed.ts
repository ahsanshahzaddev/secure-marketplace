import fs from 'node:fs'
import path from 'node:path'

// Load .env before importing env.ts so CLI execution picks up local environment variables.
const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

const STARTER_CATEGORIES = [
  { name: 'Electronics & Laptops', slug: 'electronics-laptops' },
  { name: 'Mobile Phones & Tablets', slug: 'mobile-phones-tablets' },
  { name: 'Cameras & Optics', slug: 'cameras-optics' },
  { name: 'Watches & Accessories', slug: 'watches-accessories' },
  { name: 'Home & Appliances', slug: 'home-appliances' },
  { name: 'Books & Collectibles', slug: 'books-collectibles' },
] as const

async function runSeed() {
  const [
    { env },
    { hashPassword },
    { getPayloadClient },
    { emailSchema, phoneE164Schema, strongPasswordSchema },
  ] = await Promise.all([
    import('./env'),
    import('./security/argon2'),
    import('./services/payload-client'),
    import('../lib/validation/common'),
  ])

  const adminEmailParsed = emailSchema.safeParse(env.SEED_ADMIN_EMAIL)
  if (!adminEmailParsed.success) {
    throw new Error('SEED_ADMIN_EMAIL must be set to a valid email address before running seed.')
  }

  const adminPasswordRaw = env.SEED_ADMIN_PASSWORD ?? ''
  const passwordParsed = strongPasswordSchema.safeParse(adminPasswordRaw)
  if (!passwordParsed.success) {
    const reasons = passwordParsed.error.issues.map((i) => i.message).join('; ')
    throw new Error(`SEED_ADMIN_PASSWORD is missing or too weak: ${reasons}`)
  }
  const emailLocalPart = adminEmailParsed.data.split('@')[0] ?? ''
  if (emailLocalPart.length >= 3 && adminPasswordRaw.toLowerCase().includes(emailLocalPart)) {
    throw new Error('SEED_ADMIN_PASSWORD must not contain the admin email username.')
  }

  const adminPhoneParsed = phoneE164Schema.safeParse(env.SEED_ADMIN_PHONE ?? '')
  if (!adminPhoneParsed.success) {
    throw new Error(
      'SEED_ADMIN_PHONE must be set to a valid E.164 phone number (e.g. +923000000000).',
    )
  }

  const fullName = (env.SEED_ADMIN_FULL_NAME || 'SLX Admin').trim()
  const payload = await getPayloadClient()

  // 1. Idempotent admin user creation
  const existingAdmins = await payload.find({
    collection: 'users',
    where: { email: { equals: adminEmailParsed.data } },
    limit: 1,
    overrideAccess: true,
  })

  let adminId: number
  if (existingAdmins.docs.length > 0 && existingAdmins.docs[0]) {
    adminId = existingAdmins.docs[0].id
    // The seed credentials are the local bootstrap contract. Keep an existing
    // admin in sync so changing SEED_ADMIN_PASSWORD does not leave the UI with
    // credentials that no longer match the database hash.
    const existingAdmin = existingAdmins.docs[0]
    const passwordHash = await hashPassword(adminPasswordRaw)
    await payload.update({
      collection: 'users',
      id: adminId,
      overrideAccess: true,
      data: {
        fullName,
        displayName: fullName,
        phone: adminPhoneParsed.data,
        passwordHash,
        role: 'ADMIN',
        accountStatus: 'VERIFIED',
        emailVerifiedAt: existingAdmin.emailVerifiedAt ?? new Date().toISOString(),
        phoneVerifiedAt: existingAdmin.phoneVerifiedAt ?? new Date().toISOString(),
        verifiedAt: existingAdmin.verifiedAt ?? new Date().toISOString(),
      },
    })
    console.log(`[seed] Admin user synchronized (id=${adminId}, email=${adminEmailParsed.data})`)
  } else {
    const nowIso = new Date().toISOString()
    const passwordHash = await hashPassword(adminPasswordRaw)
    const createdAdmin = await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        fullName,
        displayName: fullName,
        email: adminEmailParsed.data,
        phone: adminPhoneParsed.data,
        passwordHash,
        role: 'ADMIN',
        accountStatus: 'VERIFIED',
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: nowIso,
        verifiedAt: nowIso,
        failedLoginCount: 0,
      },
    })
    adminId = createdAdmin.id
    console.log(`[seed] Created admin user (id=${adminId}, email=${adminEmailParsed.data})`)
  }

  // 2. Idempotent starter categories
  let createdCategories = 0
  for (const cat of STARTER_CATEGORIES) {
    const normalizedName = cat.name.trim().toLowerCase()
    const existing = await payload.find({
      collection: 'categories',
      where: {
        or: [{ normalizedName: { equals: normalizedName } }, { slug: { equals: cat.slug } }],
      },
      limit: 1,
      overrideAccess: true,
    })

    if (existing.docs.length === 0) {
      await payload.create({
        collection: 'categories',
        overrideAccess: true,
        data: {
          name: cat.name,
          normalizedName,
          slug: cat.slug,
          isActive: true,
          createdBy: adminId,
        },
      })
      createdCategories += 1
    }
  }

  console.log(
    `[seed] Starter categories ensured (${createdCategories} created, ${STARTER_CATEGORIES.length - createdCategories} already present).`,
  )

  const wantsDemo = process.argv.includes('--demo') || process.env.SEED_DEMO === 'true'
  if (wantsDemo) {
    const { seedDemoData } = await import('./seed-demo')
    await seedDemoData(payload, adminId)
  }
}

runSeed()
  .then(() => {
    process.exit(0)
  })
  .catch((err) => {
    console.error('[seed] Failed:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
