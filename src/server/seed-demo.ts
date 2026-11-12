import type { Payload, Where } from 'payload'
import sharp from 'sharp'
import {
  cleanCategoryInput,
  normalizeCategoryKey,
  slugifyCategoryName,
} from '../lib/validation/listings'
import { hashPassword } from './security/argon2'
import { deletePrivateFileBytes, processAndStorePrivateFile } from './storage/files'

export const DEMO_ACCOUNT_PASSWORD = 'DemoSellerPass!2026'

async function makeDemoImageBuffer(
  label: string,
  sublabel: string,
  bgHex: string,
  width = 640,
  height = 420,
): Promise<Buffer> {
  const safeLabel = label.replace(/[<>&"]/g, '')
  const safeSub = sublabel.replace(/[<>&"]/g, '')
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${bgHex}" />
      <rect x="20" y="20" width="${width - 40}" height="${height - 40}" fill="none" stroke="#ffffff" stroke-width="3" stroke-dasharray="10 6" />
      <text x="50%" y="43%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="26" font-weight="bold">${safeLabel}</text>
      <text x="50%" y="56%" dominant-baseline="middle" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="15">${safeSub}</text>
    </svg>
  `
  return sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toBuffer()
}

interface DemoUserSeedSpec {
  key: string
  email: string
  fullName: string
  displayName: string
  phone: string
  city: string
  bio: string
  accountStatus: 'VERIFIED' | 'PENDING' | 'REJECTED' | 'SUSPENDED'
  cnic: string
  appStatus?: 'APPROVED' | 'SUBMITTED' | 'REJECTED'
  avatarColor: string
  suspensionReason?: string
  rejectionNote?: string
}

interface DemoListingSeedSpec {
  sellerKey: string
  title: string
  description: string
  price: number
  condition: 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR' | 'FOR_PARTS'
  categorySlug: string
  status: 'APPROVED' | 'PENDING' | 'UNDER_REVIEW' | 'REJECTED' | 'DRAFT' | 'REMOVED'
  availability: 'ACTIVE' | 'SOLD'
  color: string
  rejectionReason?: string
  createRevision?: boolean
  revisionTitle?: string
  revisionNotes?: string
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
    limit: 50,
    overrideAccess: true,
  })
  const catBySlug = new Map(categoriesRes.docs.map((c) => [c.slug, c.id]))
  const fallbackCatId = categoriesRes.docs[0]?.id
  if (!fallbackCatId) return

  // 2. Demo users across lifecycle states (strictly synthetic SPECIMEN data, never real PII)
  const demoUsers: DemoUserSeedSpec[] = [
    {
      key: 'seller1',
      email: 'seller1@demo.securemarket.local',
      fullName: 'Ayesha Tariq (Demo)',
      displayName: 'Ayesha T.',
      phone: '+923001112233',
      city: 'Lahore',
      bio: 'Audio enthusiast & photographer selling personally owned studio gear in Lahore.',
      accountStatus: 'VERIFIED',
      cnic: '99991-0000001-1',
      appStatus: 'APPROVED',
      avatarColor: '#0f4c81',
    },
    {
      key: 'seller2',
      email: 'seller2@demo.securemarket.local',
      fullName: 'Bilal Kamran (Demo)',
      displayName: 'Bilal K.',
      phone: '+923004445566',
      city: 'Islamabad',
      bio: 'Software engineer upgrading workstation hardware and gaming gear in Islamabad.',
      accountStatus: 'VERIFIED',
      cnic: '99991-0000002-3',
      appStatus: 'APPROVED',
      avatarColor: '#047857',
    },
    {
      key: 'seller3',
      email: 'seller3@demo.securemarket.local',
      fullName: 'Hina Siddiqui (Demo)',
      displayName: 'Hina S.',
      phone: '+923007778899',
      city: 'Karachi',
      bio: 'Collector of classic timepieces, desk accessories, and mechanical keyboards.',
      accountStatus: 'VERIFIED',
      cnic: '99991-0000003-5',
      appStatus: 'APPROVED',
      avatarColor: '#6d28d9',
    },
    {
      key: 'seller4',
      email: 'seller4@demo.securemarket.local',
      fullName: 'Hamza Raza (Demo)',
      displayName: 'Hamza R.',
      phone: '+923012223344',
      city: 'Rawalpindi',
      bio: 'Camera lens hobbyist trading prime optics and studio lighting locally.',
      accountStatus: 'VERIFIED',
      cnic: '99991-0000004-7',
      appStatus: 'APPROVED',
      avatarColor: '#b45309',
    },
    {
      key: 'seller5',
      email: 'seller5@demo.securemarket.local',
      fullName: 'Sana Mahmood (Demo)',
      displayName: 'Sana M.',
      phone: '+923023334455',
      city: 'Faisalabad',
      bio: 'Selling home espresso machines, kitchen appliances, and design books.',
      accountStatus: 'VERIFIED',
      cnic: '99991-0000005-9',
      appStatus: 'APPROVED',
      avatarColor: '#0e7490',
    },
    {
      key: 'pendingApplicant',
      email: 'pending.applicant@demo.securemarket.local',
      fullName: 'Zainab Nisar (Demo Pending)',
      displayName: 'Zainab N.',
      phone: '+923045556677',
      city: 'Lahore',
      bio: 'New member awaiting initial CNIC identity review.',
      accountStatus: 'PENDING',
      cnic: '99992-0000007-3',
      appStatus: 'SUBMITTED',
      avatarColor: '#475569',
    },
    {
      key: 'rejectedApplicant',
      email: 'rejected.applicant@demo.securemarket.local',
      fullName: 'Danish Qureshi (Demo Rejected)',
      displayName: 'Danish Q.',
      phone: '+923056667788',
      city: 'Karachi',
      bio: 'Applicant needing clearer specimen identity photo.',
      accountStatus: 'REJECTED',
      cnic: '99993-0000008-5',
      appStatus: 'REJECTED',
      rejectionNote: 'Uploaded specimen CNIC back image was cropped; please resubmit full edges.',
      avatarColor: '#991b1b',
    },
    {
      key: 'suspendedSeller',
      email: 'suspended.seller@demo.securemarket.local',
      fullName: 'Kamran Badar (Demo Suspended)',
      displayName: 'Kamran B.',
      phone: '+923067778899',
      city: 'Islamabad',
      bio: 'Demo account suspended during moderation showcase.',
      accountStatus: 'SUSPENDED',
      cnic: '99994-0000009-7',
      appStatus: 'APPROVED',
      suspensionReason:
        'Demo moderation scenario: repeated misleading ownership specimen documentation.',
      avatarColor: '#7f1d1d',
    },
  ]

  const demoPasswordHash = await hashPassword(DEMO_ACCOUNT_PASSWORD)
  const userIdByKey = new Map<string, number>()

  for (const spec of demoUsers) {
    const found = await payload.find({
      collection: 'users',
      where: { email: { equals: spec.email } },
      limit: 1,
      overrideAccess: true,
    })

    let userId: number
    if (found.docs[0]) {
      userId = found.docs[0].id
    } else {
      const avatarBytes = await makeDemoImageBuffer(
        spec.displayName,
        'SPECIMEN AVATAR',
        spec.avatarColor,
        320,
        320,
      )
      const storedAvatar = await processAndStorePrivateFile({
        kind: 'AVATAR',
        originalFilename: `${spec.key}-avatar.jpg`,
        buffer: avatarBytes,
      })

      const created = await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          fullName: spec.fullName,
          displayName: spec.displayName,
          email: spec.email,
          phone: spec.phone,
          passwordHash: demoPasswordHash,
          role: 'USER',
          accountStatus: spec.accountStatus,
          emailVerifiedAt: nowIso,
          phoneVerifiedAt: nowIso,
          verifiedAt: spec.accountStatus === 'VERIFIED' ? nowIso : undefined,
          suspensionReason: spec.suspensionReason,
          city: spec.city,
          showCity: true,
          bio: spec.bio,
          failedLoginCount: 0,
        },
      })
      userId = created.id

      const avatarDoc = await payload.create({
        collection: 'stored-files',
        overrideAccess: true,
        data: {
          owner: userId,
          kind: 'AVATAR',
          storageKey: storedAvatar.storageKey,
          originalNameSanitized: storedAvatar.originalNameSanitized,
          mimeType: storedAvatar.mimeType,
          sizeBytes: storedAvatar.sizeBytes,
          sortOrder: 0,
        },
      })

      await payload.update({
        collection: 'users',
        id: userId,
        overrideAccess: true,
        data: { avatar: avatarDoc.id },
      })
    }

    userIdByKey.set(spec.key, userId)

    // Ensure idempotent verification application for each demo user
    if (spec.appStatus) {
      const existingApp = await payload.find({
        collection: 'verification-applications',
        where: { user: { equals: userId } },
        limit: 1,
        overrideAccess: true,
      })
      if (existingApp.docs.length === 0) {
        const decisions =
          spec.appStatus === 'APPROVED'
            ? [
                {
                  decision: 'APPROVED' as const,
                  reason: 'SPECIMEN demo verification approved.',
                  decidedBy: adminId,
                  decidedAt: nowIso,
                },
              ]
            : spec.appStatus === 'REJECTED'
              ? [
                  {
                    decision: 'REJECTED' as const,
                    reason: spec.rejectionNote ?? 'SPECIMEN demo verification rejected.',
                    decidedBy: adminId,
                    decidedAt: nowIso,
                  },
                ]
              : []

        const appDoc = await payload.create({
          collection: 'verification-applications',
          overrideAccess: true,
          data: {
            user: userId,
            status: spec.appStatus,
            cnicNumber: spec.cnic,
            dateOfBirth: '1997-05-14T00:00:00.000Z',
            address: `SPECIMEN Demo Street 14, ${spec.city}`,
            city: spec.city,
            preCheckResult: { passed: true, flags: [] },
            submittedAt: nowIso,
            attemptNumber: 1,
            decisions,
          },
        })

        for (const kind of ['CNIC_FRONT', 'CNIC_BACK', 'SELFIE'] as const) {
          const docBytes = await makeDemoImageBuffer(
            `SPECIMEN ${kind}`,
            `${spec.cnic} (MOCK)`,
            '#1e293b',
          )
          const stored = await processAndStorePrivateFile({
            kind,
            originalFilename: `${spec.key}-${kind.toLowerCase()}.jpg`,
            buffer: docBytes,
          })
          await payload.create({
            collection: 'stored-files',
            overrideAccess: true,
            data: {
              owner: userId,
              kind,
              storageKey: stored.storageKey,
              originalNameSanitized: stored.originalNameSanitized,
              mimeType: stored.mimeType,
              sizeBytes: stored.sizeBytes,
              application: appDoc.id,
              sortOrder: 0,
            },
          })
        }
      }
    }
  }

  // 3. Reset the previous catalog before creating the smaller curated catalog.
  // Demo records are intentionally disposable; keeping this reset here prevents
  // old showcase products from accumulating across repeated local seed runs.
  const previousListings = await payload.find({
    collection: 'listings',
    where: { title: { contains: 'Demo' } },
    limit: 500,
    overrideAccess: true,
  })
  for (const previousListing of previousListings.docs) {
    const previousConversations = await payload.find({
      collection: 'conversations',
      where: { listing: { equals: previousListing.id } },
      limit: 100,
      overrideAccess: true,
    })
    for (const conversation of previousConversations.docs) {
      const reports = await payload.find({
        collection: 'reports',
        where: { targetConversation: { equals: conversation.id } },
        limit: 100,
        overrideAccess: true,
      })
      for (const report of reports.docs) {
        await payload.delete({ collection: 'reports', id: report.id, overrideAccess: true })
      }
      const messages = await payload.find({
        collection: 'messages',
        where: { conversation: { equals: conversation.id } },
        limit: 500,
        overrideAccess: true,
      })
      for (const message of messages.docs) {
        await payload.delete({ collection: 'messages', id: message.id, overrideAccess: true })
      }
      await payload.delete({
        collection: 'conversations',
        id: conversation.id,
        overrideAccess: true,
      })
    }

    const listingFiles = await payload.find({
      collection: 'stored-files',
      where: { listing: { equals: previousListing.id } },
      limit: 100,
      overrideAccess: true,
    })
    for (const file of listingFiles.docs) {
      await deletePrivateFileBytes(file.storageKey)
      await payload.delete({ collection: 'stored-files', id: file.id, overrideAccess: true })
    }

    const revisions = await payload.find({
      collection: 'listing-revisions',
      where: { listing: { equals: previousListing.id } },
      limit: 100,
      overrideAccess: true,
    })
    for (const revision of revisions.docs) {
      const revisionFiles = await payload.find({
        collection: 'stored-files',
        where: { revision: { equals: revision.id } },
        limit: 100,
        overrideAccess: true,
      })
      for (const file of revisionFiles.docs) {
        await deletePrivateFileBytes(file.storageKey)
        await payload.delete({ collection: 'stored-files', id: file.id, overrideAccess: true })
      }
      await payload.delete({
        collection: 'listing-revisions',
        id: revision.id,
        overrideAccess: true,
      })
    }

    const listingReports = await payload.find({
      collection: 'reports',
      where: { targetListing: { equals: previousListing.id } },
      limit: 100,
      overrideAccess: true,
    })
    for (const report of listingReports.docs) {
      await payload.delete({ collection: 'reports', id: report.id, overrideAccess: true })
    }
    await payload.delete({ collection: 'listings', id: previousListing.id, overrideAccess: true })
  }

  // A small catalog gives the public marketplace focus while retaining enough
  // lifecycle coverage for moderation, revisions, reporting, and messaging.
  const curatedTitles = new Set([
    'Sony WH-1000XM5 Wireless Headphones (Demo)',
    'ThinkPad X1 Carbon Gen 11 Laptop (Demo)',
    'Breville Bambino Plus Espresso Machine (Demo)',
    'Keychron Q1 Pro QMK Wireless Keyboard (Demo)',
    'Fujifilm X-T30 II Mirrorless Body (Demo)',
    'PlayStation 5 Slim Disc Edition (Demo)',
    'Seiko Presage Cocktail Time Watch (Demo)',
    'Draft Mechanical Keyboard Listing (Demo)',
    'Vintage Polaroid SX-70 Instant Camera (Removed Demo)',
    'Casio G-Shock GA-B2100 Tough Solar Bluetooth (Demo)',
  ])

  // 3. Idempotent curated demo listings
  const demoSpecs: DemoListingSeedSpec[] = [
    // 15 APPROVED + ACTIVE public storefront listings
    {
      sellerKey: 'seller1',
      title: 'Sony WH-1000XM5 Wireless Headphones (Demo)',
      description:
        'Lightly used noise-cancelling headphones with original hard case and braided cable. Available for local meetup in Lahore.',
      price: 78000,
      condition: 'LIKE_NEW',
      categorySlug: 'audio-headphones',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#0f4c81',
      createRevision: true,
      revisionTitle: 'Sony WH-1000XM5 Wireless Headphones - Revised (Demo)',
      revisionNotes: 'Updated with extra USB-C adapter pouch note and fresh evidence photo.',
    },
    {
      sellerKey: 'seller2',
      title: 'ThinkPad X1 Carbon Gen 11 Laptop (Demo)',
      description:
        'Core i7-1365U, 16GB LPDDR5, 512GB NVMe SSD. Clean battery health and original 65W charger included. Islamabad meetup.',
      price: 265000,
      condition: 'GOOD',
      categorySlug: 'electronics-laptops',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#047857',
    },
    {
      sellerKey: 'seller3',
      title: 'Apple Watch Series 9 45mm Aluminum (Demo)',
      description:
        'Midnight aluminum case with original sport band and magnetic fast charger. Zero screen scratches.',
      price: 96000,
      condition: 'LIKE_NEW',
      categorySlug: 'watches-accessories',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#6d28d9',
      createRevision: true,
      revisionTitle: 'Apple Watch Series 9 45mm Aluminum + Extra Loop (Demo)',
      revisionNotes: 'Added woven nylon sport loop in box.',
    },
    {
      sellerKey: 'seller4',
      title: 'Sigma 35mm f/1.4 DG DN Art Lens (E-Mount) (Demo)',
      description:
        'Sharp wide prime for Sony mirrorless bodies. Includes hood, front/rear caps, and padded pouch.',
      price: 195000,
      condition: 'LIKE_NEW',
      categorySlug: 'cameras-optics',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#b45309',
    },
    {
      sellerKey: 'seller5',
      title: 'Breville Bambino Plus Espresso Machine (Demo)',
      description:
        'Compact automatic microfoam espresso brewer with stainless portafilter and tamper. Descaled monthly.',
      price: 112000,
      condition: 'GOOD',
      categorySlug: 'home-appliances',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#0e7490',
    },
    {
      sellerKey: 'seller6',
      title: 'Samsung Galaxy Tab S9 128GB Wi-Fi (Demo)',
      description:
        '11-inch Dynamic AMOLED tablet with S Pen included. Great for university lecture notes and reading PDFs.',
      price: 158000,
      condition: 'LIKE_NEW',
      categorySlug: 'mobile-phones-tablets',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#1d4ed8',
    },
    {
      sellerKey: 'seller1',
      title: 'Focusrite Scarlett 2i2 4th Gen Interface (Demo)',
      description:
        'Two-channel USB-C audio interface for vocals and acoustic guitar recording. Mint studio desk condition.',
      price: 54000,
      condition: 'NEW',
      categorySlug: 'audio-headphones',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#1e3a8a',
    },
    {
      sellerKey: 'seller2',
      title: 'Nintendo Switch OLED White Bundle (Demo)',
      description:
        '7-inch OLED handheld with dock, Joy-Con grip, tempered glass applied from day one, and carry case.',
      price: 89000,
      condition: 'LIKE_NEW',
      categorySlug: 'gaming-consoles',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#065f46',
    },
    {
      sellerKey: 'seller3',
      title: 'Keychron Q1 Pro QMK Wireless Keyboard (Demo)',
      description:
        'CNC aluminum 75% mechanical keyboard with tactile switches, PBT keycaps, and Mac/Windows key set.',
      price: 46500,
      condition: 'LIKE_NEW',
      categorySlug: 'electronics-laptops',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#5b21b6',
    },
    {
      sellerKey: 'seller4',
      title: 'Ricoh GR IIIx Urban Edition Camera (Demo)',
      description:
        '40mm equivalent pocket street camera with 2800 shutter actuations, two batteries, and wrist strap.',
      price: 255000,
      condition: 'LIKE_NEW',
      categorySlug: 'cameras-optics',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#92400e',
    },
    {
      sellerKey: 'seller5',
      title: 'Design of Everyday Things + Refactoring Bundle (Demo)',
      description:
        'Clean hardcover + paperback computer science and UX design study set with zero markings inside.',
      price: 9500,
      condition: 'GOOD',
      categorySlug: 'books-collectibles',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#0f766e',
    },
    {
      sellerKey: 'seller6',
      title: 'Google Pixel 8 Pro 256GB Unlocked (Demo)',
      description:
        'Bay blue color, non-PTA specimen prototype demo phone for software testing and mobile photography.',
      price: 162000,
      condition: 'GOOD',
      categorySlug: 'mobile-phones-tablets',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#1e40af',
    },
    {
      sellerKey: 'seller1',
      title: 'Sennheiser HD 600 Open-Back Reference Headphones (Demo)',
      description:
        'Classic audiophile studio reference headphones with fresh OEM velour earpads and 3.5mm/6.35mm cable.',
      price: 84000,
      condition: 'GOOD',
      categorySlug: 'audio-headphones',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#172554',
    },
    {
      sellerKey: 'seller3',
      title: 'Casio G-Shock GA-B2100 Tough Solar Bluetooth (Demo)',
      description: 'Stealth black octagonal bezel watch with solar charging and box tin.',
      price: 38000,
      condition: 'LIKE_NEW',
      categorySlug: 'watches-accessories',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#4c1d95',
    },
    {
      sellerKey: 'seller5',
      title: 'Coway AirMega 150 HEPA Air Purifier (Demo)',
      description: 'Quiet bedroom air purifier with spare GreenHEPA filter pack sealed in box.',
      price: 59000,
      condition: 'NEW',
      categorySlug: 'home-appliances',
      status: 'APPROVED',
      availability: 'ACTIVE',
      color: '#155e75',
    },
    // 3 APPROVED + SOLD listings
    {
      sellerKey: 'seller2',
      title: 'Xbox Series S 512GB Console (Sold Demo)',
      description: 'Sold locally with two controllers and original HDMI 2.1 cable.',
      price: 68000,
      condition: 'GOOD',
      categorySlug: 'gaming-consoles',
      status: 'APPROVED',
      availability: 'SOLD',
      color: '#374151',
    },
    {
      sellerKey: 'seller4',
      title: 'DJI Mini 3 Fly More Combo Drone (Sold Demo)',
      description: 'Sub-250g folding camera drone with three flight batteries and charging hub.',
      price: 175000,
      condition: 'LIKE_NEW',
      categorySlug: 'cameras-optics',
      status: 'APPROVED',
      availability: 'SOLD',
      color: '#4b5563',
    },
    {
      sellerKey: 'seller6',
      title: 'Clean Architecture & DDIA Hardcover Pair (Sold Demo)',
      description: 'Clean engineering reference volumes sold to campus buyer.',
      price: 8200,
      condition: 'LIKE_NEW',
      categorySlug: 'books-collectibles',
      status: 'APPROVED',
      availability: 'SOLD',
      color: '#334155',
    },
    // 2 PENDING new listings for /admin/products/review
    {
      sellerKey: 'seller1',
      title: 'Fujifilm X-T30 II Mirrorless Body (Demo)',
      description:
        'Well-maintained camera body, low shutter count (~1900), includes battery, metal grip, and strap.',
      price: 210000,
      condition: 'GOOD',
      categorySlug: 'cameras-optics',
      status: 'PENDING',
      availability: 'ACTIVE',
      color: '#334155',
    },
    {
      sellerKey: 'seller3',
      title: 'Apple iPad Air M2 11-inch 128GB (Demo)',
      description: 'Space Gray iPad Air M2 with box, braided USB-C cable, and magnetic folio.',
      price: 169000,
      condition: 'NEW',
      categorySlug: 'mobile-phones-tablets',
      status: 'PENDING',
      availability: 'ACTIVE',
      color: '#312e81',
    },
    // 1 UNDER_REVIEW listing
    {
      sellerKey: 'seller2',
      title: 'PlayStation 5 Slim Disc Edition (Demo)',
      description:
        'Includes one DualSense controller, horizontal feet, and power cable. Tested and working cleanly.',
      price: 148000,
      condition: 'LIKE_NEW',
      categorySlug: 'gaming-consoles',
      status: 'UNDER_REVIEW',
      availability: 'ACTIVE',
      color: '#1e293b',
    },
    // 1 REJECTED listing
    {
      sellerKey: 'seller2',
      title: 'Seiko Presage Cocktail Time Watch (Demo)',
      description: 'Automatic dress watch with box. Needs clearer ownership photo.',
      price: 92000,
      condition: 'FAIR',
      categorySlug: 'watches-accessories',
      status: 'REJECTED',
      availability: 'ACTIVE',
      rejectionReason:
        'Please upload a clearer specimen ownership photo showing the watch serial back.',
      color: '#7f1d1d',
    },
    // 1 DRAFT listing
    {
      sellerKey: 'seller1',
      title: 'Draft Mechanical Keyboard Listing (Demo)',
      description: 'Draft listing saved before uploading final photos.',
      price: 18500,
      condition: 'GOOD',
      categorySlug: 'electronics-laptops',
      status: 'DRAFT',
      availability: 'ACTIVE',
      color: '#475569',
    },
    // 2 REMOVED listings
    {
      sellerKey: 'suspendedSeller',
      title: 'Unverified Flash Sale Laptop Bundle (Removed Demo)',
      description: 'Moderation demo record removed alongside seller suspension.',
      price: 120000,
      condition: 'NEW',
      categorySlug: 'electronics-laptops',
      status: 'REMOVED',
      availability: 'ACTIVE',
      rejectionReason: 'Removed during demo moderation: specimen ownership discrepancy.',
      color: '#450a0a',
    },
    {
      sellerKey: 'seller4',
      title: 'Vintage Polaroid SX-70 Instant Camera (Removed Demo)',
      description: 'Collectible folding SLR withdrawn from public display pending recalibration.',
      price: 64000,
      condition: 'FOR_PARTS',
      categorySlug: 'cameras-optics',
      status: 'REMOVED',
      availability: 'ACTIVE',
      rejectionReason: 'Removed during catalog cleanup demo.',
      color: '#57534e',
    },
  ]

  const curatedSpecs = demoSpecs.filter((spec) => curatedTitles.has(spec.title))
  let createdCount = 0
  const listingByTitle = new Map<string, { id: number; sellerId: number; status: string }>()

  for (let idx = 0; idx < curatedSpecs.length; idx += 1) {
    const spec = curatedSpecs[idx]!
    const sellerId = userIdByKey.get(spec.sellerKey)
    if (!sellerId) continue

    const existing = await payload.find({
      collection: 'listings',
      where: {
        and: [{ seller: { equals: sellerId } }, { title: { equals: spec.title } }],
      },
      limit: 1,
      overrideAccess: true,
    })

    if (existing.docs[0]) {
      listingByTitle.set(spec.title, {
        id: existing.docs[0].id,
        sellerId,
        status: existing.docs[0].status,
      })
      continue
    }

    const categoryId = catBySlug.get(spec.categorySlug) ?? fallbackCatId

    const listing = await payload.create({
      collection: 'listings',
      overrideAccess: true,
      data: {
        seller: sellerId,
        title: spec.title,
        description: spec.description,
        price: spec.price,
        condition: spec.condition,
        category: categoryId,
        serialNumber: `DEMO-SN-${String(1001 + idx)}`,
        ownershipNotes: 'SPECIMEN demo ownership note for local prototype testing.',
        status: spec.status,
        availability: spec.availability,
        rejectionReason: spec.rejectionReason,
        submittedAt: spec.status === 'DRAFT' ? undefined : nowIso,
        approvedAt: spec.status === 'APPROVED' ? nowIso : undefined,
        decisions:
          spec.status === 'REMOVED'
            ? [
                {
                  decision: 'REMOVED',
                  reason: spec.rejectionReason ?? 'Removed during demo moderation.',
                  decidedBy: adminId,
                  decidedAt: nowIso,
                },
              ]
            : undefined,
      },
    })

    const photoBytes = await makeDemoImageBuffer(
      spec.title.slice(0, 26),
      'SPECIMEN LISTING PHOTO',
      spec.color,
    )
    const storedPhoto = await processAndStorePrivateFile({
      kind: 'LISTING_PHOTO',
      originalFilename: `demo-product-${idx + 1}.jpg`,
      buffer: photoBytes,
    })
    const photoDoc = await payload.create({
      collection: 'stored-files',
      overrideAccess: true,
      data: {
        owner: sellerId,
        kind: 'LISTING_PHOTO',
        storageKey: storedPhoto.storageKey,
        originalNameSanitized: storedPhoto.originalNameSanitized,
        mimeType: storedPhoto.mimeType,
        sizeBytes: storedPhoto.sizeBytes,
        listing: listing.id,
        sortOrder: 0,
      },
    })

    const evBytes = await makeDemoImageBuffer(
      'SPECIMEN EVIDENCE',
      `DEMO-SN-${String(1001 + idx)}`,
      '#0f172a',
    )
    const storedEv = await processAndStorePrivateFile({
      kind: 'OWNERSHIP_PHOTO',
      originalFilename: `specimen-evidence-${idx + 1}.jpg`,
      buffer: evBytes,
    })
    const evDoc = await payload.create({
      collection: 'stored-files',
      overrideAccess: true,
      data: {
        owner: sellerId,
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
          title: spec.revisionTitle ?? `${spec.title} - Revised`,
          description: spec.revisionNotes
            ? `${spec.description} ${spec.revisionNotes}`
            : `${spec.description} Updated with extra details.`,
          category: categoryId,
          serialNumber: `DEMO-SN-${String(1001 + idx)}-REV`,
          ownershipNotes: 'SPECIMEN updated ownership note.',
          status: 'PENDING',
          proposedPhotoIds: [photoDoc.id],
          proposedEvidenceIds: [evDoc.id],
        },
      })
    }

    listingByTitle.set(spec.title, {
      id: listing.id,
      sellerId,
      status: listing.status,
    })
    createdCount += 1
  }

  // 4. Idempotent demo conversations & messages
  const seller1Id = userIdByKey.get('seller1')!
  const seller2Id = userIdByKey.get('seller2')!
  const seller3Id = userIdByKey.get('seller3')!
  const seller5Id = userIdByKey.get('seller5')!

  const conversationSpecs = [
    {
      listingTitle: 'Sony WH-1000XM5 Wireless Headphones (Demo)',
      buyerId: seller2Id,
      sellerId: seller1Id,
      messages: [
        {
          senderId: seller2Id,
          body: 'Hi Ayesha, are the Sony WH-1000XM5 headphones still available for pickup this week?',
          read: true,
        },
        {
          senderId: seller1Id,
          body: 'Yes! Battery holds ~28 hours with ANC on and the original case is included.',
          read: true,
        },
        {
          senderId: seller2Id,
          body: 'Great, could we meet near Gulberg Liberty roundabout tomorrow around 5pm?',
          read: false,
        },
      ],
    },
    {
      listingTitle: 'ThinkPad X1 Carbon Gen 11 Laptop (Demo)',
      buyerId: seller3Id,
      sellerId: seller2Id,
      messages: [
        {
          senderId: seller3Id,
          body: 'Hello Bilal, does the ThinkPad X1 Carbon still show full battery capacity in Lenovo Vantage?',
          read: true,
        },
        {
          senderId: seller2Id,
          body: 'Yes, battery health is at 94% with around 42 charge cycles.',
          read: false,
        },
      ],
    },
    {
      listingTitle: 'Breville Bambino Plus Espresso Machine (Demo)',
      buyerId: seller1Id,
      sellerId: seller5Id,
      messages: [
        {
          senderId: seller1Id,
          body: 'Hi Sana, does the Breville include both pressurized and non-pressurized filter baskets?',
          read: false,
        },
      ],
    },
  ]

  const conversationIds: number[] = []
  for (const cSpec of conversationSpecs) {
    const listingRef = listingByTitle.get(cSpec.listingTitle)
    if (!listingRef) continue

    const existingConv = await payload.find({
      collection: 'conversations',
      where: {
        and: [{ listing: { equals: listingRef.id } }, { buyer: { equals: cSpec.buyerId } }],
      },
      limit: 1,
      overrideAccess: true,
    })

    let convId: number
    if (existingConv.docs[0]) {
      convId = existingConv.docs[0].id
    } else {
      const conv = await payload.create({
        collection: 'conversations',
        overrideAccess: true,
        data: {
          listing: listingRef.id,
          buyer: cSpec.buyerId,
          seller: cSpec.sellerId,
          lastMessageAt: nowIso,
        },
      })
      convId = conv.id

      for (const msg of cSpec.messages) {
        await payload.create({
          collection: 'messages',
          overrideAccess: true,
          data: {
            conversation: convId,
            sender: msg.senderId,
            body: msg.body,
            readAt: msg.read ? nowIso : undefined,
          },
        })
      }
    }
    conversationIds.push(convId)
  }

  // 5. Idempotent demo reports across OPEN, REVIEWING, RESOLVED, and DISMISSED
  const seller4Id = userIdByKey.get('seller4')!
  const suspendedId = userIdByKey.get('suspendedSeller')!
  const laptopRef = listingByTitle.get('ThinkPad X1 Carbon Gen 11 Laptop (Demo)')
  const keyboardRef = listingByTitle.get('Keychron Q1 Pro QMK Wireless Keyboard (Demo)')
  const watchRef = listingByTitle.get('Casio G-Shock GA-B2100 Tough Solar Bluetooth (Demo)')

  const reportSpecs = [
    laptopRef
      ? {
          reporterId: seller4Id,
          targetType: 'LISTING' as const,
          targetId: laptopRef.id,
          reason: 'MISLEADING_INFO' as const,
          details:
            'Demo open report: buyer wants admin to double-check RAM configuration description on this demo laptop.',
          status: 'OPEN' as const,
          activeUniqueKey: `${seller4Id}:LISTING:${laptopRef.id}`,
        }
      : null,
    conversationIds[1]
      ? {
          reporterId: seller3Id,
          targetType: 'CONVERSATION' as const,
          targetId: conversationIds[1],
          reason: 'OTHER' as const,
          details:
            'Demo reviewing report: checking meetup location guideline compliance in thread.',
          status: 'REVIEWING' as const,
          activeUniqueKey: `${seller3Id}:CONVERSATION:${conversationIds[1]}`,
        }
      : null,
    {
      reporterId: seller1Id,
      targetType: 'USER' as const,
      targetId: suspendedId,
      reason: 'SCAM_OR_FRAUD' as const,
      details:
        'Demo resolved report: specimen account suspended after ownership mismatch verification.',
      status: 'RESOLVED' as const,
      resolutionNote: 'User account suspended and affected demo listing removed.',
      resolvedBy: adminId,
      resolvedAt: nowIso,
    },
    keyboardRef && watchRef
      ? {
          reporterId: seller5Id,
          targetType: 'LISTING' as const,
          targetId: watchRef.id,
          reason: 'COUNTERFEIT_OR_STOLEN' as const,
          details:
            'Demo dismissed report: ownership evidence invoice confirmed authentic specimen unit.',
          status: 'DISMISSED' as const,
          resolutionNote: 'Evidence photo and serial stamp verified consistent with product specs.',
          resolvedBy: adminId,
          resolvedAt: nowIso,
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null)

  for (const rSpec of reportSpecs) {
    const targetField: Where =
      rSpec.targetType === 'LISTING'
        ? { targetListing: { equals: rSpec.targetId } }
        : rSpec.targetType === 'USER'
          ? { targetUser: { equals: rSpec.targetId } }
          : { targetConversation: { equals: rSpec.targetId } }

    const existingReport = await payload.find({
      collection: 'reports',
      where: {
        and: [
          { reporter: { equals: rSpec.reporterId } },
          { targetType: { equals: rSpec.targetType } },
          targetField,
          { details: { equals: rSpec.details } },
        ],
      },
      limit: 1,
      overrideAccess: true,
    })

    if (existingReport.docs.length > 0) continue

    await payload.create({
      collection: 'reports',
      overrideAccess: true,
      data: {
        reporter: rSpec.reporterId,
        targetType: rSpec.targetType,
        targetListing: rSpec.targetType === 'LISTING' ? rSpec.targetId : undefined,
        targetUser: rSpec.targetType === 'USER' ? rSpec.targetId : undefined,
        targetConversation: rSpec.targetType === 'CONVERSATION' ? rSpec.targetId : undefined,
        reason: rSpec.reason,
        details: rSpec.details,
        status: rSpec.status,
        resolutionNote: 'resolutionNote' in rSpec ? rSpec.resolutionNote : undefined,
        resolvedBy: 'resolvedBy' in rSpec ? rSpec.resolvedBy : undefined,
        resolvedAt: 'resolvedAt' in rSpec ? rSpec.resolvedAt : undefined,
        activeUniqueKey: 'activeUniqueKey' in rSpec ? rSpec.activeUniqueKey : undefined,
      },
    })
  }

  console.log(
    `[seed:demo] Demo seed complete (${createdCount} curated listings, ${demoUsers.length} demo accounts, ${conversationIds.length} conversations, ${reportSpecs.length} reports).`,
  )
}
