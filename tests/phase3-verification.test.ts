import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Actor } from '@/server/services'

const envFilePath = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFilePath)
}

describe('Phase 3 Private File Storage, WebAuthn & Identity Verification', () => {
  let services: typeof import('@/server/services')
  let readPrivateFileBytes: typeof import('@/server/storage/files').readPrivateFileBytes

  const runId = Date.now()
  let phoneCounter = 0
  const nextPhone = () => {
    phoneCounter += 1
    return `031${String(runId).slice(-6)}${String(phoneCounter).padStart(2, '0')}`
  }

  async function makeSampleJpeg(withExif = false): Promise<Buffer> {
    let pipeline = sharp({
      create: {
        width: 40,
        height: 40,
        channels: 3,
        background: { r: 15, g: 76, b: 129 },
      },
    })
    if (withExif) {
      pipeline = pipeline.withMetadata({
        exif: {
          IFD0: {
            Copyright: 'SensitiveCameraGPSMarker',
          },
        },
      })
    }
    return pipeline.jpeg().toBuffer()
  }

  async function createVerifiedContactUser(tag: string) {
    const email = `p3-${tag}-${runId}@example.com`
    const password = 'phase3testpassword123'
    const reg = await services.registerUser(
      {
        fullName: `Phase3 ${tag}`,
        displayName: `P3${tag}`,
        email,
        phone: nextPhone(),
        password,
        confirmPassword: password,
        acceptTerms: true,
      },
      { ip: `10.3.${phoneCounter}.1` },
    )
    const payload = await services.getPayloadClient()
    const nowIso = new Date().toISOString()
    await payload.update({
      collection: 'users',
      id: reg.user.id,
      overrideAccess: true,
      data: {
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: nowIso,
      },
    })
    const actor = await services.resolveSessionActor(reg.rawToken)
    return { userId: reg.user.id, actor, payload }
  }

  beforeAll(async () => {
    services = await import('@/server/services')
    ;({ readPrivateFileBytes } = await import('@/server/storage/files'))
  })

  it('validates uploads, strips EXIF metadata, rejects SVG/oversized/invalid files, and enforces file ACLs', async () => {
    const owner = await createVerifiedContactUser('fileowner')
    const intruder = await createVerifiedContactUser('intruder')
    const adminActor: Actor = {
      kind: 'admin',
      userId: 1,
      role: 'ADMIN',
      accountStatus: 'VERIFIED',
      email: 'admin@securemarket.local',
      displayName: 'Admin',
    }

    // 1. Valid JPEG upload with EXIF -> EXIF stripped
    const jpegWithExif = await makeSampleJpeg(true)
    expect(jpegWithExif.toString('latin1')).toContain('SensitiveCameraGPSMarker')

    const uploaded = await services.uploadPrivateFile(owner.actor, {
      kind: 'CNIC_FRONT',
      filename: '../../weird name(1).jpg',
      buffer: jpegWithExif,
    })
    expect(uploaded.mimeType).toBe('image/jpeg')
    expect(uploaded.originalName).toBe('weird_name_1_.jpg')

    const fileDoc = await owner.payload.findByID({
      collection: 'stored-files',
      id: uploaded.id,
      overrideAccess: true,
    })
    const storedBytes = await readPrivateFileBytes(fileDoc.storageKey)
    const storedMeta = await sharp(storedBytes).metadata()
    expect(storedMeta.exif).toBeUndefined()
    expect(storedBytes.toString('latin1')).not.toContain('SensitiveCameraGPSMarker')

    // 2. Reject SVG & disguised SVG
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    await expect(
      services.uploadPrivateFile(owner.actor, {
        kind: 'CNIC_FRONT',
        filename: 'attack.svg',
        buffer: svgBuf,
      }),
    ).rejects.toThrow(services.ValidationError)

    await expect(
      services.uploadPrivateFile(owner.actor, {
        kind: 'CNIC_FRONT',
        filename: 'disguised.jpg',
        buffer: svgBuf,
      }),
    ).rejects.toThrow(services.ValidationError)

    // 3. Reject PDF for KYC image kind & reject invalid bytes
    await expect(
      services.uploadPrivateFile(owner.actor, {
        kind: 'CNIC_FRONT',
        filename: 'doc.pdf',
        buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj'),
      }),
    ).rejects.toThrow(services.ValidationError)

    await expect(
      services.uploadPrivateFile(owner.actor, {
        kind: 'CNIC_FRONT',
        filename: 'fake.jpg',
        buffer: Buffer.from('MZ\x90\x00notanimageatall'),
      }),
    ).rejects.toThrow(services.ValidationError)

    // 4. Reject oversized file (> 5 MiB image)
    const hugeBuf = Buffer.alloc(5 * 1024 * 1024 + 100, 0xff)
    hugeBuf[0] = 0xff
    hugeBuf[1] = 0xd8
    hugeBuf[2] = 0xff
    await expect(
      services.uploadPrivateFile(owner.actor, {
        kind: 'CNIC_FRONT',
        filename: 'huge.jpg',
        buffer: hugeBuf,
      }),
    ).rejects.toThrow(/size limit/i)

    // 5. Private file access control: owner & admin allowed, anonymous & other user receive NotFoundError (404)
    const ownerRead = await services.getAuthorizedFileStreamPayload(owner.actor, uploaded.id)
    expect(ownerRead.buffer.length).toBeGreaterThan(0)

    const adminRead = await services.getAuthorizedFileStreamPayload(adminActor, uploaded.id)
    expect(adminRead.buffer.length).toBeGreaterThan(0)

    await expect(
      services.getAuthorizedFileStreamPayload(services.anonymousActor, uploaded.id),
    ).rejects.toThrow(services.NotFoundError)

    await expect(
      services.getAuthorizedFileStreamPayload(intruder.actor, uploaded.id),
    ).rejects.toThrow(services.NotFoundError)
  })

  it('generates and verifies WebAuthn registration options and rejects invalid/reused/wrong-origin challenges', async () => {
    const user = await createVerifiedContactUser('webauthn')

    const { options } = await services.generatePasskeyRegistrationOptions(user.actor)
    expect(options.rp.id).toBe('localhost')
    expect(options.authenticatorSelection?.authenticatorAttachment).toBe('platform')
    expect(options.authenticatorSelection?.userVerification).toBe('required')

    // Invalid challenge token rejected
    await expect(
      services.verifyPasskeyRegistration(user.actor, {
        challengeToken: 'invalid_challenge_token_123456',
        deviceLabel: 'Test Laptop',
        response: { id: 'abc', rawId: 'abc', type: 'public-key', response: {} },
      }),
    ).rejects.toThrow(services.ValidationError)

    // Wrong origin rejected when using real verifyRegistrationResponse
    const { options: opts2, challengeToken: tok2 } =
      await services.generatePasskeyRegistrationOptions(user.actor)
    const clientDataEvilOrigin = Buffer.from(
      JSON.stringify({
        type: 'webauthn.create',
        challenge: opts2.challenge,
        origin: 'https://evil.example.com',
      }),
    ).toString('base64url')

    await expect(
      services.verifyPasskeyRegistration(user.actor, {
        challengeToken: tok2,
        deviceLabel: 'Evil Origin Device',
        response: {
          id: 'cred-evil',
          rawId: 'cred-evil',
          type: 'public-key',
          response: {
            clientDataJSON: clientDataEvilOrigin,
            attestationObject: 'o2NmbXRkbm9uZWdhdHRTdG10oGhhdXRoRGF0YVg',
          },
        },
      }),
    ).rejects.toThrow(services.ValidationError)

    // Reusing tok2 after consumption fails even before attestation check
    await expect(
      services.verifyPasskeyRegistration(user.actor, {
        challengeToken: tok2,
        deviceLabel: 'Replay Attempt',
        response: { id: 'cred-evil', rawId: 'cred-evil', type: 'public-key', response: {} },
      }),
    ).rejects.toThrow(services.ValidationError)

    // Valid mocked authenticator verification succeeds and persists credential
    const { options: opts3, challengeToken: tok3 } =
      await services.generatePasskeyRegistrationOptions(user.actor)
    const mockVerifier = (async (args: { expectedChallenge: string }) => {
      expect(args.expectedChallenge).toBe(opts3.challenge)
      return {
        verified: true,
        registrationInfo: {
          fmt: 'none',
          aaguid: '00000000-0000-0000-0000-000000000000',
          credential: {
            id: `mock-cred-${runId}`,
            publicKey: new Uint8Array([1, 2, 3, 4, 5]),
            counter: 0,
            transports: ['internal'],
          },
          credentialType: 'public-key',
          attestationObject: new Uint8Array([1]),
          userVerified: true,
          credentialDeviceType: 'singleDevice',
          credentialBackedUp: false,
          origin: 'http://localhost:3000',
          rpID: 'localhost',
        },
      }
    }) as unknown as Parameters<typeof services.verifyPasskeyRegistration>[2]

    const saved = await services.verifyPasskeyRegistration(
      user.actor,
      {
        challengeToken: tok3,
        deviceLabel: 'Mocked Laptop Passkey',
        response: { id: `mock-cred-${runId}`, rawId: `mock-cred-${runId}`, type: 'public-key', response: {} },
      },
      mockVerifier,
    )
    expect(saved.credentialId).toBe(`mock-cred-${runId}`)
    expect(saved.deviceLabel).toBe('Mocked Laptop Passkey')

    // Reusing tok3 is rejected
    await expect(
      services.verifyPasskeyRegistration(
        user.actor,
        {
          challengeToken: tok3,
          deviceLabel: 'Replay',
          response: { id: 'x', rawId: 'x', type: 'public-key', response: {} },
        },
        mockVerifier,
      ),
    ).rejects.toThrow(services.ValidationError)
  })

  it('validates verification submission, prevents cross-user files & duplicates, supports resubmission, and hides superseded files from user', async () => {
    const applicant = await createVerifiedContactUser('applicant')
    const otherUser = await createVerifiedContactUser('other')
    const adminActor: Actor = {
      kind: 'admin',
      userId: 1,
      role: 'ADMIN',
      accountStatus: 'VERIFIED',
      email: 'admin@securemarket.local',
      displayName: 'Admin',
    }

    const jpeg = await makeSampleJpeg(false)
    const front1 = await services.uploadPrivateFile(applicant.actor, {
      kind: 'CNIC_FRONT',
      filename: 'front1.jpg',
      buffer: jpeg,
    })
    const back1 = await services.uploadPrivateFile(applicant.actor, {
      kind: 'CNIC_BACK',
      filename: 'back1.jpg',
      buffer: jpeg,
    })
    const selfie1 = await services.uploadPrivateFile(applicant.actor, {
      kind: 'SELFIE',
      filename: 'selfie1.jpg',
      buffer: jpeg,
    })
    const otherFile = await services.uploadPrivateFile(otherUser.actor, {
      kind: 'CNIC_FRONT',
      filename: 'other.jpg',
      buffer: jpeg,
    })

    // Cannot submit before registering a passkey
    await expect(
      services.submitVerificationApplication(applicant.actor, {
        cnicNumber: '12345-1234567-1',
        dateOfBirth: '1999-05-10',
        address: 'House 12, Street 4, Sector G-10',
        city: 'Islamabad',
        cnicFrontFileId: front1.id,
        cnicBackFileId: back1.id,
        selfieFileId: selfie1.id,
      }),
    ).rejects.toThrow(/passkey/i)

    // Register mocked passkey directly
    await applicant.payload.create({
      collection: 'webauthn-credentials',
      overrideAccess: true,
      data: {
        user: applicant.userId,
        credentialId: `app-cred-${runId}`,
        publicKey: 'AQID',
        counter: 0,
        deviceLabel: 'Applicant Device',
      },
    })

    // Invalid CNIC rejected
    await expect(
      services.submitVerificationApplication(applicant.actor, {
        cnicNumber: '12345',
        dateOfBirth: '1999-05-10',
        address: 'House 12, Street 4, Sector G-10',
        city: 'Islamabad',
        cnicFrontFileId: front1.id,
        cnicBackFileId: back1.id,
        selfieFileId: selfie1.id,
      }),
    ).rejects.toThrow()

    // Under-18 DOB rejected
    await expect(
      services.submitVerificationApplication(applicant.actor, {
        cnicNumber: '12345-1234567-1',
        dateOfBirth: '2015-05-10',
        address: 'House 12, Street 4, Sector G-10',
        city: 'Islamabad',
        cnicFrontFileId: front1.id,
        cnicBackFileId: back1.id,
        selfieFileId: selfie1.id,
      }),
    ).rejects.toThrow()

    // Cannot attach another user's file ID
    await expect(
      services.submitVerificationApplication(applicant.actor, {
        cnicNumber: '12345-1234567-1',
        dateOfBirth: '1999-05-10',
        address: 'House 12, Street 4, Sector G-10',
        city: 'Islamabad',
        cnicFrontFileId: otherFile.id,
        cnicBackFileId: back1.id,
        selfieFileId: selfie1.id,
      }),
    ).rejects.toThrow(services.ValidationError)

    // Valid submission succeeds
    const app1 = await services.submitVerificationApplication(applicant.actor, {
      cnicNumber: '12345-1234567-1',
      dateOfBirth: '1999-05-10',
      address: 'House 12, Street 4, Sector G-10',
      city: 'Islamabad',
      cnicFrontFileId: front1.id,
      cnicBackFileId: back1.id,
      selfieFileId: selfie1.id,
    })
    expect(app1.status).toBe('SUBMITTED')
    expect(app1.attemptNumber).toBe(1)
    expect(app1.preCheckResult?.label).toBe('Automated pre-check (simulated)')
    expect(app1.preCheckResult?.allChecksPassed).toBe(true)

    // Duplicate active application rejected
    await expect(
      services.submitVerificationApplication(applicant.actor, {
        cnicNumber: '12345-1234567-1',
        dateOfBirth: '1999-05-10',
        address: 'House 12, Street 4, Sector G-10',
        city: 'Islamabad',
        cnicFrontFileId: front1.id,
        cnicBackFileId: back1.id,
        selfieFileId: selfie1.id,
      }),
    ).rejects.toThrow(services.ConflictError)

    // Simulate admin requesting more info (Phase 4 flow) -> user replaces CNIC front and resubmits
    await applicant.payload.update({
      collection: 'verification-applications',
      id: app1.id,
      overrideAccess: true,
      data: {
        status: 'MORE_INFO_REQUIRED',
        infoRequestMessage: 'Please upload a clearer CNIC front image.',
      },
    })
    await applicant.payload.update({
      collection: 'users',
      id: applicant.userId,
      overrideAccess: true,
      data: { accountStatus: 'MORE_INFO_REQUIRED' },
    })

    const front2 = await services.uploadPrivateFile(applicant.actor, {
      kind: 'CNIC_FRONT',
      filename: 'front2.jpg',
      buffer: jpeg,
    })

    const app2 = await services.submitVerificationApplication(applicant.actor, {
      cnicNumber: '12345-1234567-1',
      dateOfBirth: '1999-05-10',
      address: 'House 12, Street 4, Sector G-10',
      city: 'Islamabad',
      cnicFrontFileId: front2.id,
      cnicBackFileId: back1.id,
      selfieFileId: selfie1.id,
    })
    expect(app2.attemptNumber).toBe(2)
    expect(app2.status).toBe('SUBMITTED')

    // Replaced file (front1) is superseded -> inaccessible to user (NotFoundError), accessible to admin
    await expect(
      services.getAuthorizedFileStreamPayload(applicant.actor, front1.id),
    ).rejects.toThrow(services.NotFoundError)

    const adminHistoricalRead = await services.getAuthorizedFileStreamPayload(adminActor, front1.id)
    expect(adminHistoricalRead.buffer.length).toBeGreaterThan(0)
  })
})
