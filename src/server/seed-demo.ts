import type { Payload } from 'payload'
import sharp from 'sharp'
import { cleanCategoryInput, normalizeCategoryKey, slugifyCategoryName } from '../lib/validation/listings'
import { hashPassword } from './security/argon2'
import { processAndStorePrivateFile } from './storage/files'

async function makeDemoImageBuffer(label: string, bgHex: string): Promise<Buffer> {
  const safeLabel = label.replace(/[<>&"]/g, '')
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="640" height="420">
      <rect width="100%" height="100%" fill="${bgHex}" />
      <rect x="24" y="24" width="592" height="372" fill="none" stroke="#ffffff" stroke-width="3" stroke-dasharray="10 6" />
      <text x="50%" y="44%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="28" font-weight="bold">${safeLabel}</text>
      <text x="50%" y="56%" dominant-baseline="middle" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="16">SECUREMARKET DEMO PLACEHOLDER</text>
    </svg>
  `
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer()
}

export async function seedDemoData(payload: Payload, adminId: number): Promise<void> {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Demo seeding is allowed in development mode only.')
  }

  const nowIso = new Date().toISOString()

  // 1. Demo dynamic categories
  const demoCatNames = ['Audio & Headphones', 'Gaming Consoles']
  for (const rawName of demoCatNames) {
    const name = cleanCategoryInput(rawName)
    const normalizedName = normalizeCategoryKey(name)
    const slug = slugifyCategoryName(name)
    const existing = await payload.find({
      collection: 'categories',
      where: { normalizedName: { equals: normalizedName } },
      limit: 1,
      overrideAccess: true,
    })
    if (existing.docs.length === 0) {
      await payload.create({
        collection: 'categories',
        overrideAccess: true,
        data: { name, normalizedName, slug, isActive: true, createdBy: adminId },
      })
    }
  }

  const categoriesRes = await payload.find({
    collection: 'categories',
    where: { isActive: { equals: true } },
    limit: 20,
    overrideAccess: true,
  })
  const catBySlug = new Map(categoriesRes.docs.map((c) => [c.slug, c.id]))
  const fallbackCatId = categoriesRes.docs[0]?.id
  if (!fallbackCatId) return

  // 2. Demo verified sellers (never real CNICs)
  const demoUsers = [
    {
      email: 'seller1@demo.securemarket.local',
      fullName: 'Ayesha Demo Seller',
      displayName: 'Ayesha S.',
      phone: '+923001112233',
      city: 'Lahore',
    },
    {
      email: 'seller2@demo.securemarket.local',
      fullName: 'Bilal Demo Seller',
      displayName: 'Bilal K.',
      phone: '+923004445566',
      city: 'Islamabad',
    },
  ]

  const demoPasswordHash = await hashPassword('DemoSellerPass!2026')
  const sellerIds: number[] = []

  for (const u of demoUsers) {
    const found = await payload.find({
      collection: 'users',
      where: { email: { equals: u.email } },
      limit: 1,
      overrideAccess: true,
    })
    if (found.docs[0]) {
      sellerIds.push(found.docs[0].id)
    } else {
      const created = await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          fullName: u.fullName,
          displayName: u.displayName,
          email: u.email,
          phone: u.phone,
          passwordHash: demoPasswordHash,
          role: 'USER',
          accountStatus: 'VERIFIED',
          emailVerifiedAt: nowIso,
          phoneVerifiedAt: nowIso,
          verifiedAt: nowIso,
          city: u.city,
          failedLoginCount: 0,
        },
      })
      sellerIds.push(created.id)
    }
  }

  const seller1Id = sellerIds[0]!
  const seller2Id = sellerIds[1]!

  // 3. Idempotent demo listings across states
  const demoSpecs = [
    {
      sellerId: seller1Id,
      title: 'Sony WH-1000XM5 Wireless Headphones (Demo)',
      description: 'Lightly used noise-cancelling headphones with original case and cable. Available for local meetup in Lahore.',
      price: 78000,
      condition: 'LIKE_NEW' as const,
      categoryId: catBySlug.get('audio-headphones') ?? fallbackCatId,
      status: 'APPROVED' as const,
      color: '#0f4c81',
      createRevision: true,
    },
    {
      sellerId: seller2Id,
      title: 'ThinkPad X1 Carbon Gen 11 Laptop (Demo)',
      description: 'Core i7, 16GB RAM, 512GB NVMe SSD. Clean condition with charger. Islamabad meetup.',
      price: 265000,
      condition: 'GOOD' as const,
      categoryId: catBySlug.get('electronics-laptops') ?? fallbackCatId,
      status: 'APPROVED' as const,
      color: '#047857',
      createRevision: false,
    },
    {
      sellerId: seller1Id,
      title: 'Fujifilm X-T30 II Mirrorless Body (Demo)',
      description: 'Well-maintained camera body, low shutter count, includes battery and strap.',
      price: 210000,
      condition: 'GOOD' as const,
      categoryId: catBySlug.get('cameras-optics') ?? fallbackCatId,
      status: 'PENDING' as const,
      color: '#334155',
      createRevision: false,
    },
    {
      sellerId: seller2Id,
      title: 'PlayStation 5 Slim Disc Edition (Demo)',
      description: 'Includes one DualSense controller and power cable. Tested and working.',
      price: 148000,
      condition: 'LIKE_NEW' as const,
      categoryId: catBySlug.get('gaming-consoles') ?? fallbackCatId,
      status: 'UNDER_REVIEW' as const,
      color: '#1e293b',
      createRevision: false,
    },
    {
      sellerId: seller1Id,
      title: 'Draft Mechanical Keyboard Listing (Demo)',
      description: 'Draft listing saved before uploading final photos.',
      price: 18500,
      condition: 'GOOD' as const,
      categoryId: catBySlug.get('electronics-laptops') ?? fallbackCatId,
      status: 'DRAFT' as const,
      color: '#475569',
      createRevision: false,
    },
    {
      sellerId: seller2Id,
      title: 'Seiko Presage Cocktail Time Watch (Demo)',
      description: 'Automatic dress watch with box. Needs clearer ownership photo.',
      price: 92000,
      condition: 'FAIR' as const,
      categoryId: catBySlug.get('watches-accessories') ?? fallbackCatId,
      status: 'REJECTED' as const,
      rejectionReason: 'Please upload a clearer specimen ownership photo showing the watch.',
      color: '#7f1d1d',
      createRevision: false,
    },
  ]

  let createdCount = 0
  for (const spec of demoSpecs) {
    const existing = await payload.find({
      collection: 'listings',
      where: {
        and: [{ seller: { equals: spec.sellerId } }, { title: { equals: spec.title } }],
      },
      limit: 1,
      overrideAccess: true,
    })
    if (existing.docs.length > 0) continue

    const listing = await payload.create({
      collection: 'listings',
      overrideAccess: true,
      data: {
        seller: spec.sellerId,
        title: spec.title,
        description: spec.description,
        price: spec.price,
        condition: spec.condition,
        category: spec.categoryId,
        serialNumber: `DEMO-SN-${Math.floor(1000 + Math.random() * 9000)}`,
        ownershipNotes: 'SPECIMEN demo ownership note for local prototype testing.',
        status: spec.status,
        availability: 'ACTIVE',
        rejectionReason: spec.rejectionReason,
        submittedAt: spec.status === 'DRAFT' ? undefined : nowIso,
        approvedAt: spec.status === 'APPROVED' ? nowIso : undefined,
      },
    })

    const photoBytes = await makeDemoImageBuffer(spec.title.slice(0, 26), spec.color)
    const storedPhoto = await processAndStorePrivateFile({
      kind: 'LISTING_PHOTO',
      originalFilename: 'demo-product.jpg',
      buffer: photoBytes,
    })
    const photoDoc = await payload.create({
      collection: 'stored-files',
      overrideAccess: true,
      data: {
        owner: spec.sellerId,
        kind: 'LISTING_PHOTO',
        storageKey: storedPhoto.storageKey,
        originalNameSanitized: storedPhoto.originalNameSanitized,
        mimeType: storedPhoto.mimeType,
        sizeBytes: storedPhoto.sizeBytes,
        listing: listing.id,
        sortOrder: 0,
      },
    })

    const evBytes = await makeDemoImageBuffer('SPECIMEN EVIDENCE', '#0f172a')
    const storedEv = await processAndStorePrivateFile({
      kind: 'OWNERSHIP_PHOTO',
      originalFilename: 'specimen-evidence.jpg',
      buffer: evBytes,
    })
    const evDoc = await payload.create({
      collection: 'stored-files',
      overrideAccess: true,
      data: {
        owner: spec.sellerId,
        kind: 'OWNERSHIP_PHOTO',
        storageKey: storedEv.storageKey,
        originalNameSanitized: storedEv.originalNameSanitized,
        mimeType: storedEv.mimeType,
        sizeBytes: storedEv.sizeBytes,
        listing: listing.id,
        sortOrder: 0,
      },
    })

    if (spec.createRevision) {
      await payload.create({
        collection: 'listing-revisions',
        overrideAccess: true,
        data: {
          listing: listing.id,
          title: `${spec.title} - Revised`,
          description: `${spec.description} Updated with extra carry pouch details.`,
          category: spec.categoryId,
          serialNumber: 'DEMO-SN-REV',
          ownershipNotes: 'SPECIMEN updated ownership note.',
          status: 'PENDING',
          proposedPhotoIds: [photoDoc.id],
          proposedEvidenceIds: [evDoc.id],
        },
      })
    }

    createdCount += 1
  }

  console.log(`[seed:demo] Demo seed complete (${createdCount} new demo listings created).`)
}
