'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser'
import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Fingerprint,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FieldError,
  Input,
  Label,
  Textarea,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import { cn } from '@/lib/cn'
import {
  verificationPersonalInfoSchema,
  type FileKind,
} from '@/lib/validation/verification'
import type { StoredFileDto } from '@/server/services/files'
import type { VerificationOverviewDto } from '@/server/services/verification'
import type { WebAuthnCredentialDto } from '@/server/services/webauthn'

const STEPS = [
  { id: 1, title: 'Email & Phone' },
  { id: 2, title: 'Personal Info' },
  { id: 3, title: 'CNIC Upload' },
  { id: 4, title: 'Selfie Capture' },
  { id: 5, title: 'Device Passkey' },
  { id: 6, title: 'Review & Submit' },
] as const

export function VerificationWizard({ initialOverview }: { initialOverview: VerificationOverviewDto }) {
  const router = useRouter()
  const { notify } = useToast()
  const overview = initialOverview

  const [step, setStep] = useState<number>(1)

  // Step 2: Personal info
  const [cnicNumber, setCnicNumber] = useState(overview.latestApplication?.cnicNumber ?? '')
  const [dateOfBirth, setDateOfBirth] = useState(overview.latestApplication?.dateOfBirth ?? '')
  const [address, setAddress] = useState(overview.latestApplication?.address ?? '')
  const [city, setCity] = useState(overview.latestApplication?.city ?? '')
  const [personalErrors, setPersonalErrors] = useState<Record<string, string[]>>({})

  // Step 3 & 4: Uploaded files
  const [cnicFront, setCnicFront] = useState<StoredFileDto | null>(overview.activeFiles.cnicFront)
  const [cnicBack, setCnicBack] = useState<StoredFileDto | null>(overview.activeFiles.cnicBack)
  const [selfie, setSelfie] = useState<StoredFileDto | null>(overview.activeFiles.selfie)
  const [uploadingKind, setUploadingKind] = useState<FileKind | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)

  // Step 4: Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)

  // Step 5: Passkeys
  const [passkeys, setPasskeys] = useState<WebAuthnCredentialDto[]>(overview.passkeys)
  const [deviceLabel, setDeviceLabel] = useState('My Device')
  const [registeringPasskey, setRegisteringPasskey] = useState(false)
  const [passkeyError, setPasskeyError] = useState<string | null>(null)
  const webAuthnSupported = useSyncExternalStore(
    () => () => {},
    () => browserSupportsWebAuthn(),
    () => true,
  )

  // Step 6: Submit
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop()
        }
        streamRef.current = null
      }
    }
  }, [])

  function stopCamera() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraActive(false)
  }

  async function startCamera() {
    setCameraError(null)
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser. Use the fallback upload below.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)
      // Attach after state renders video element
      window.requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      })
    } catch {
      setCameraError(
        'Camera permission was denied or no camera was detected. Use the fallback image upload below.',
      )
    }
  }

  async function uploadFile(kind: FileKind, file: File | Blob, filename: string) {
    setUploadError(null)
    setUploadingKind(kind)
    try {
      const formData = new FormData()
      formData.append('kind', kind)
      formData.append('file', file, filename)

      const res = await fetch('/api/files', {
        method: 'POST',
        body: formData,
      })
      const json = (await res.json().catch(() => ({}))) as {
        file?: StoredFileDto
        error?: { message?: string }
      }
      if (!res.ok || !json.file) {
        setUploadError(json.error?.message ?? 'Upload failed. Please try another file.')
        return
      }

      if (kind === 'CNIC_FRONT') setCnicFront(json.file)
      if (kind === 'CNIC_BACK') setCnicBack(json.file)
      if (kind === 'SELFIE') setSelfie(json.file)

      notify({ title: 'File uploaded securely', variant: 'success' })
    } catch {
      setUploadError('Network error during upload.')
    } finally {
      setUploadingKind(null)
    }
  }

  async function captureSelfieFromCamera() {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera preview is not ready yet.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9),
    )
    if (!blob) {
      setCameraError('Could not capture image from camera.')
      return
    }
    stopCamera()
    await uploadFile('SELFIE', blob, `selfie-${Date.now()}.jpg`)
  }

  async function handleRegisterPasskey() {
    setPasskeyError(null)
    if (!webAuthnSupported) {
      setPasskeyError('WebAuthn passkeys are not supported in this browser.')
      return
    }
    if (!deviceLabel.trim()) {
      setPasskeyError('Enter a name for this device passkey.')
      return
    }

    setRegisteringPasskey(true)
    try {
      const optRes = await postJson<{
        options: PublicKeyCredentialCreationOptionsJSON
        challengeToken: string
      }>('/api/webauthn/register/options', { deviceLabel: deviceLabel.trim() })

      if (!optRes.ok || !optRes.data) {
        setPasskeyError(optRes.message ?? 'Could not initialize passkey registration.')
        return
      }

      const attestation = await startRegistration({ optionsJSON: optRes.data.options })

      const verifyRes = await postJson<{ credential: WebAuthnCredentialDto }>(
        '/api/webauthn/register/verify',
        {
          challengeToken: optRes.data.challengeToken,
          deviceLabel: deviceLabel.trim(),
          response: attestation,
        },
      )

      if (!verifyRes.ok || !verifyRes.data) {
        setPasskeyError(verifyRes.message ?? 'Passkey verification failed.')
        return
      }

      setPasskeys((prev) => [verifyRes.data!.credential, ...prev])
      notify({
        title: 'Passkey registered',
        description: `Registered "${verifyRes.data.credential.deviceLabel}"`,
        variant: 'success',
      })
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Passkey prompt was cancelled or timed out.'
          : 'Passkey registration failed. Ensure you are on localhost or HTTPS with a screen lock/biometric authenticator enabled.'
      setPasskeyError(msg)
    } finally {
      setRegisteringPasskey(false)
    }
  }

  function validatePersonalStep(): boolean {
    const parsed = verificationPersonalInfoSchema.safeParse({
      cnicNumber,
      dateOfBirth,
      address,
      city,
    })
    if (!parsed.success) {
      const errs: Record<string, string[]> = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || '_form'
        errs[key] ??= []
        errs[key].push(issue.message)
      }
      setPersonalErrors(errs)
      return false
    }
    setPersonalErrors({})
    return true
  }

  async function handleSubmitApplication() {
    setSubmitError(null)
    if (!overview.emailVerified || !overview.phoneVerified) {
      setSubmitError('Verify both your email and phone number before submitting.')
      return
    }
    if (!validatePersonalStep()) {
      setSubmitError('Please fix your personal details in Step 2.')
      return
    }
    if (!cnicFront || !cnicBack || !selfie) {
      setSubmitError('Upload CNIC front, CNIC back, and a selfie before submitting.')
      return
    }
    if (passkeys.length === 0) {
      setSubmitError('Register a device passkey in Step 5 before submitting.')
      return
    }

    setSubmitting(true)
    const res = await postJson('/api/verification/submit', {
      cnicNumber,
      dateOfBirth,
      address,
      city,
      cnicFrontFileId: cnicFront.id,
      cnicBackFileId: cnicBack.id,
      selfieFileId: selfie.id,
    })
    setSubmitting(false)

    if (!res.ok) {
      setSubmitError(res.message ?? 'Submission failed.')
      return
    }

    notify({
      title: 'Application submitted',
      description: 'Your verification application is now awaiting admin review.',
      variant: 'success',
    })
    router.refresh()
  }

  const personalComplete = verificationPersonalInfoSchema.safeParse({
    cnicNumber,
    dateOfBirth,
    address,
    city,
  }).success

  const stepDone: Record<number, boolean> = {
    1: overview.emailVerified && overview.phoneVerified,
    2: personalComplete,
    3: Boolean(cnicFront && cnicBack),
    4: Boolean(selfie),
    5: passkeys.length > 0,
    6: overview.accountStatus === 'UNDER_REVIEW' || overview.accountStatus === 'VERIFIED',
  }

  // If application is currently submitted/under review or already verified, show read-only status summary.
  if (!overview.canSubmit) {
    const preCheck = overview.latestApplication?.preCheckResult
    return (
      <Card>
        <CardHeader>
          <CardTitle>Application Status</CardTitle>
          <CardDescription>
            {overview.accountStatus === 'VERIFIED'
              ? 'Your identity has been approved.'
              : `Submitted attempt #${overview.latestApplication?.attemptNumber ?? 1}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {preCheck ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">Automated pre-check (simulated)</p>
                <Badge variant={preCheck.allChecksPassed ? 'info' : 'warning'}>
                  {preCheck.allChecksPassed ? 'Checks Passed (Simulated)' : 'Attention Needed'}
                </Badge>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-slate-700">
                <li>CNIC format valid: {preCheck.cnicFormatValid ? 'Yes' : 'No'}</li>
                <li>Age 18+ eligible: {preCheck.ageEligible ? 'Yes' : 'No'}</li>
                <li>Required documents present: {preCheck.requiredDocumentsPresent ? 'Yes' : 'No'}</li>
                <li>Images decodable: {preCheck.imagesDecodable ? 'Yes' : 'No'}</li>
                <li>Passkey registered: {preCheck.passkeyExists ? 'Yes' : 'No'}</li>
              </ul>
              <p className="mt-2 text-xs text-slate-500">
                This simulated pre-check never grants automatic approval; an administrator reviews all
                submissions.
              </p>
            </div>
          ) : null}

          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            Back to Dashboard Overview
          </Link>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((item) => {
          const active = step === item.id
          const done = stepDone[item.id]
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id !== 4) stopCamera()
                setStep(item.id)
              }}
              className={cn(
                'flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer',
                active
                  ? 'border-[#0f4c81] bg-sky-50/70'
                  : 'border-slate-200 bg-white hover:bg-slate-50',
              )}
            >
              <div className="flex w-full items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">Step {item.id}</span>
                {done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                ) : null}
              </div>
              <span className="mt-1 text-xs font-semibold text-slate-900">{item.title}</span>
            </button>
          )
        })}
      </div>

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 1: Email &amp; Phone Verification</CardTitle>
            <CardDescription>
              Both contact channels must be verified before you can submit your identity application.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-900">Email verification</span>
                  <Badge variant={overview.emailVerified ? 'success' : 'warning'}>
                    {overview.emailVerified ? 'Verified' : 'Incomplete'}
                  </Badge>
                </div>
                {!overview.emailVerified ? (
                  <Link
                    href="/auth/verify-email"
                    className="mt-3 inline-flex h-8 items-center rounded-lg bg-[#0f4c81] px-3 text-xs font-medium text-white hover:bg-[#0c3d68]"
                  >
                    Verify Email
                  </Link>
                ) : null}
              </div>

              <div className="rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-900">Phone OTP (Simulated)</span>
                  <Badge variant={overview.phoneVerified ? 'success' : 'warning'}>
                    {overview.phoneVerified ? 'Verified' : 'Incomplete'}
                  </Badge>
                </div>
                {!overview.phoneVerified ? (
                  <Link
                    href="/auth/verify-phone"
                    className="mt-3 inline-flex h-8 items-center rounded-lg bg-[#0f4c81] px-3 text-xs font-medium text-white hover:bg-[#0c3d68]"
                  >
                    Verify Phone
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="flex justify-end">
              <Button onClick={() => setStep(2)}>Next: Personal Info</Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 2: Personal Information</CardTitle>
            <CardDescription>
              Sensitive identity details are never exposed on public profiles or public APIs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="cnicNumber" required>
                  CNIC Number (#####-#######-#)
                </Label>
                <Input
                  id="cnicNumber"
                  placeholder="12345-1234567-1"
                  className="mt-1"
                  value={cnicNumber}
                  hasError={Boolean(personalErrors.cnicNumber)}
                  onChange={(e) => setCnicNumber(e.target.value)}
                />
                <FieldError message={personalErrors.cnicNumber?.[0]} />
              </div>

              <div>
                <Label htmlFor="dateOfBirth" required>
                  Date of Birth (18+ required)
                </Label>
                <Input
                  id="dateOfBirth"
                  type="date"
                  className="mt-1"
                  value={dateOfBirth}
                  hasError={Boolean(personalErrors.dateOfBirth)}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
                <FieldError message={personalErrors.dateOfBirth?.[0]} />
              </div>
            </div>

            <div>
              <Label htmlFor="city" required>
                City
              </Label>
              <Input
                id="city"
                placeholder="e.g. Lahore"
                className="mt-1"
                value={city}
                hasError={Boolean(personalErrors.city)}
                onChange={(e) => setCity(e.target.value)}
              />
              <FieldError message={personalErrors.city?.[0]} />
            </div>

            <div>
              <Label htmlFor="address" required>
                Residential Address
              </Label>
              <Textarea
                id="address"
                rows={3}
                placeholder="House, street, sector/block..."
                className="mt-1"
                value={address}
                hasError={Boolean(personalErrors.address)}
                onChange={(e) => setAddress(e.target.value)}
              />
              <FieldError message={personalErrors.address?.[0]} />
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button
                onClick={() => {
                  if (validatePersonalStep()) setStep(3)
                }}
              >
                Next: CNIC Upload
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 3: CNIC Document Upload</CardTitle>
            <CardDescription>
              Upload clear JPEG, PNG, or WebP images (max 5 MB each). EXIF/GPS metadata is stripped
              automatically on the server.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm font-medium text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>Prototype: Use mock/specimen documents, not real CNIC documents.</span>
            </div>

            {uploadError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {uploadError}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  { kind: 'CNIC_FRONT' as const, label: 'CNIC Front Image', current: cnicFront },
                  { kind: 'CNIC_BACK' as const, label: 'CNIC Back Image', current: cnicBack },
                ] as const
              ).map((slot) => (
                <div key={slot.kind} className="space-y-3 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">{slot.label}</span>
                    <Badge variant={slot.current ? 'success' : 'neutral'}>
                      {slot.current ? 'Uploaded' : 'Required'}
                    </Badge>
                  </div>

                  {slot.current ? (
                    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/files/${slot.current.id}`}
                        alt={slot.label}
                        className="h-44 w-full object-contain"
                      />
                    </div>
                  ) : null}

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {uploadingKind === slot.kind
                      ? 'Uploading...'
                      : slot.current
                        ? `Replace ${slot.label}`
                        : `Upload ${slot.label}`}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={uploadingKind !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void uploadFile(slot.kind, f, f.name)
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>
              ))}
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button onClick={() => setStep(4)}>Next: Selfie Capture</Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 4 ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 4: Selfie Capture</CardTitle>
            <CardDescription>
              Capture a live photo using your camera, or use the fallback upload if no camera is
              available.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <strong>Prototype Notice:</strong> Facial recognition, liveness detection, and
              automated face matching are not implemented. An administrator reviews your selfie
              manually.
            </div>

            {cameraError ? (
              <div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
              >
                {cameraError}
              </div>
            ) : null}

            {uploadError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
              >
                {uploadError}
              </div>
            ) : null}

            {cameraActive ? (
              <div className="space-y-3">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-black">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="mx-auto max-h-72 w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={captureSelfieFromCamera} loading={uploadingKind === 'SELFIE'}>
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    Capture Photo
                  </Button>
                  <Button variant="outline" onClick={stopCamera}>
                    Cancel Camera
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {selfie ? (
                  <div className="space-y-2">
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/files/${selfie.id}`}
                        alt="Captured selfie"
                        className="mx-auto h-56 w-full object-contain"
                      />
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" onClick={startCamera}>
                    {selfie ? (
                      <>
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        Retake with Camera
                      </>
                    ) : (
                      <>
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        Open Camera
                      </>
                    )}
                  </Button>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {uploadingKind === 'SELFIE'
                      ? 'Uploading...'
                      : 'Fallback image upload (if camera unavailable)'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={uploadingKind !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void uploadFile('SELFIE', f, f.name)
                        e.target.value = ''
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="flex justify-between pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  stopCamera()
                  setStep(3)
                }}
              >
                Back
              </Button>
              <Button
                onClick={() => {
                  stopCamera()
                  setStep(5)
                }}
              >
                Next: Device Passkey
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 5 ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 5: Passkey Registration (WebAuthn)</CardTitle>
            <CardDescription>
              Register a platform passkey to confirm device-local user verification. Requires
              localhost or HTTPS.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-sky-950">
              <Fingerprint className="mt-0.5 h-5 w-5 shrink-0 text-[#0f4c81]" aria-hidden="true" />
              <p>
                Your device confirms it&apos;s you with its own fingerprint, face, or PIN.
                SecureMarket never receives your fingerprint.
              </p>
            </div>

            {!webAuthnSupported ? (
              <div
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900"
              >
                This browser does not support WebAuthn passkeys. Try a modern Chrome, Firefox,
                Edge, or Safari browser on localhost or HTTPS.
              </div>
            ) : null}

            {passkeyError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-800"
              >
                {passkeyError}
              </div>
            ) : null}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Label htmlFor="deviceLabel" required>
                  Device label
                </Label>
                <Input
                  id="deviceLabel"
                  className="mt-1"
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                />
              </div>
              <Button
                onClick={handleRegisterPasskey}
                loading={registeringPasskey}
                disabled={!webAuthnSupported}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Register Passkey
              </Button>
            </div>

            {passkeys.length > 0 ? (
              <div className="rounded-lg border border-slate-200 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Registered passkeys ({passkeys.length})
                </p>
                <ul className="mt-2 space-y-1.5">
                  {passkeys.map((pk) => (
                    <li key={pk.id} className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-900">{pk.deviceLabel}</span>
                      <Badge variant="success">Registered</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex justify-between pt-2">
              <Button variant="outline" onClick={() => setStep(4)}>
                Back
              </Button>
              <Button onClick={() => setStep(6)}>Next: Review &amp; Submit</Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === 6 ? (
        <Card>
          <CardHeader>
            <CardTitle>Step 6: Review &amp; Submit</CardTitle>
            <CardDescription>
              Confirm all verification steps below. All checks are validated again on the server.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {submitError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-800"
              >
                {submitError}
              </div>
            ) : null}

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4">
              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium text-slate-900">1. Email &amp; Phone Verification</p>
                  <p className="text-xs text-slate-500">
                    Email: {overview.emailVerified ? 'Verified' : 'Pending'} · Phone:{' '}
                    {overview.phoneVerified ? 'Verified' : 'Pending'}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                  Edit
                </Button>
              </div>

              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium text-slate-900">2. Personal Information</p>
                  <p className="text-xs text-slate-500">
                    CNIC: {cnicNumber || 'Not entered'} · DOB: {dateOfBirth || 'Not entered'} ·{' '}
                    City: {city || 'Not entered'}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                  Edit
                </Button>
              </div>

              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium text-slate-900">3. CNIC Specimen Documents</p>
                  <p className="text-xs text-slate-500">
                    Front: {cnicFront ? 'Uploaded' : 'Missing'} · Back:{' '}
                    {cnicBack ? 'Uploaded' : 'Missing'}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep(3)}>
                  Edit
                </Button>
              </div>

              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium text-slate-900">4. Selfie Capture</p>
                  <p className="text-xs text-slate-500">{selfie ? 'Captured' : 'Missing'}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep(4)}>
                  Edit
                </Button>
              </div>

              <div className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium text-slate-900">5. Device Passkey (WebAuthn)</p>
                  <p className="text-xs text-slate-500">
                    {passkeys.length > 0
                      ? `${passkeys.length} passkey registered`
                      : 'Not registered'}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep(5)}>
                  Edit
                </Button>
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <Button variant="outline" onClick={() => setStep(5)}>
                Back
              </Button>
              <Button onClick={handleSubmitApplication} loading={submitting}>
                Submit Verification Application
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
