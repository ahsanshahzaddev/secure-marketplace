'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, FileText, Info, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  FieldError,
  Input,
  Label,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from '@/components/ui'
import { postJson } from '@/lib/api-client'
import type { FileKind } from '@/lib/validation/verification'
import {
  LISTING_CONDITIONS,
  submitListingFieldsSchema,
  type ListingAvailability,
  type ListingCondition,
} from '@/lib/validation/listings'
import type { GeneratedListingDraft } from '@/server/providers/gemini-listing-generator'
import type { CategoryDto } from '@/server/services/dto'
import type { StoredFileDto } from '@/server/services/files'
import type { SellerListingDto } from '@/server/services/listings'
import { CategoryPicker } from './CategoryPicker'

const CONDITION_LABELS: Record<ListingCondition, string> = {
  NEW: 'New',
  LIKE_NEW: 'Like New',
  GOOD: 'Good',
  FAIR: 'Fair',
  FOR_PARTS: 'For Parts',
}

const EVIDENCE_KIND_OPTIONS: Array<{ value: FileKind; label: string }> = [
  { value: 'OWNERSHIP_INVOICE', label: 'Purchase Invoice / Receipt (Image or PDF)' },
  { value: 'OWNERSHIP_WARRANTY', label: 'Warranty Documentation (Image or PDF)' },
  { value: 'OWNERSHIP_PHOTO', label: 'Ownership Photo (Handwritten Note + Date / Box)' },
  { value: 'OWNERSHIP_OTHER', label: 'Other Ownership Document (Requires Note)' },
]

export function ListingFormClient({
  categories,
  initialListing,
}: {
  categories: CategoryDto[]
  initialListing?: SellerListingDto
}) {
  const router = useRouter()
  const { notify } = useToast()

  const isApprovedMode = initialListing?.status === 'APPROVED'
  const activeRevision = initialListing?.activeRevision ?? null
  const rejectedRevision = initialListing?.latestRejectedRevision ?? null

  // When editing an APPROVED listing with an open revision, prefill material fields from the revision
  const materialSource = isApprovedMode && activeRevision ? activeRevision : initialListing

  const [title, setTitle] = useState(materialSource?.title ?? '')
  const [description, setDescription] = useState(materialSource?.description ?? '')
  const [price, setPrice] = useState(
    initialListing?.price !== null && initialListing?.price !== undefined
      ? String(initialListing.price)
      : '',
  )
  const [condition, setCondition] = useState<string>(initialListing?.condition ?? 'GOOD')
  const [availability, setAvailability] = useState<ListingAvailability>(
    initialListing?.availability ?? 'ACTIVE',
  )
  const [categoryId, setCategoryId] = useState<number | null>(
    materialSource?.categoryId ?? null,
  )
  const [serialNumber, setSerialNumber] = useState(materialSource?.serialNumber ?? '')
  const [ownershipNotes, setOwnershipNotes] = useState(materialSource?.ownershipNotes ?? '')

  const [photos, setPhotos] = useState<StoredFileDto[]>(materialSource?.photos ?? [])
  const [evidenceFiles, setEvidenceFiles] = useState<StoredFileDto[]>(
    materialSource?.evidenceFiles ?? [],
  )
  const [evidenceKind, setEvidenceKind] = useState<FileKind>('OWNERSHIP_INVOICE')

  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [uploadingEvidence, setUploadingEvidence] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savingNonMaterial, setSavingNonMaterial] = useState(false)
  const [withdrawingRev, setWithdrawingRev] = useState(false)
  const [confirmWithdrawRev, setConfirmWithdrawRev] = useState(false)

  const [formError, setFormError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({})

  // AI Listing Generator state (draft-only; never auto-saves or auto-submits)
  const [selectedAiPhotoIds, setSelectedAiPhotoIds] = useState<number[]>(() =>
    (materialSource?.photos ?? []).slice(0, 3).map((p) => p.id),
  )
  const [generatingAi, setGeneratingAi] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiGenerated, setAiGenerated] = useState(false)
  const [aiHighlights, setAiHighlights] = useState<string[]>([])
  const [pendingAiDraft, setPendingAiDraft] = useState<GeneratedListingDraft | null>(null)

  async function uploadAsset(kind: FileKind, file: File): Promise<StoredFileDto | null> {
    const fd = new FormData()
    fd.append('kind', kind)
    fd.append('file', file, file.name)
    const res = await fetch('/api/files', { method: 'POST', body: fd })
    const json = (await res.json().catch(() => ({}))) as {
      file?: StoredFileDto
      error?: { message?: string }
    }
    if (!res.ok || !json.file) {
      setFormError(json.error?.message ?? 'File upload failed.')
      return null
    }
    return json.file
  }

  async function handlePhotoUpload(files: FileList | null) {
    if (!files || files.length === 0) return
    setFormError(null)
    if (photos.length + files.length > 8) {
      setFormError('Maximum 8 product photographs allowed.')
      return
    }
    setUploadingPhoto(true)
    const uploaded: StoredFileDto[] = []
    for (const f of Array.from(files)) {
      const stored = await uploadAsset('LISTING_PHOTO', f)
      if (stored) uploaded.push(stored)
    }
    setUploadingPhoto(false)
    if (uploaded.length > 0) {
      setPhotos((prev) => [...prev, ...uploaded].slice(0, 8))
      setSelectedAiPhotoIds((prev) => {
        const next = [...prev]
        for (const item of uploaded) {
          if (next.length >= 3) break
          if (!next.includes(item.id)) next.push(item.id)
        }
        return next
      })
      notify({ title: 'Photograph uploaded', variant: 'success' })
    }
  }

  function toggleAiPhotoSelection(photoId: number) {
    setAiError(null)
    setSelectedAiPhotoIds((prev) => {
      if (prev.includes(photoId)) {
        return prev.filter((id) => id !== photoId)
      }
      if (prev.length >= 3) {
        setAiError('You can select up to 3 photos for AI analysis.')
        return prev
      }
      return [...prev, photoId]
    })
  }

  function applyGeneratedDraft(draft: GeneratedListingDraft) {
    setTitle(draft.title)
    setDescription(draft.description)
    if (
      draft.suggestedCategoryId !== null &&
      categories.some((c) => c.id === draft.suggestedCategoryId)
    ) {
      setCategoryId(draft.suggestedCategoryId)
    }
    if (
      !isApprovedMode &&
      draft.suggestedCondition !== null &&
      LISTING_CONDITIONS.includes(draft.suggestedCondition)
    ) {
      setCondition(draft.suggestedCondition)
    }
    setAiHighlights(draft.highlights)
    setAiGenerated(true)
    setPendingAiDraft(null)
    notify({
      title: 'Listing draft generated',
      description: 'Review and edit the AI-generated fields before saving or submitting.',
      variant: 'success',
    })
  }

  async function handleGenerateWithAi() {
    setAiError(null)
    const validSelected = selectedAiPhotoIds
      .filter((id) => photos.some((p) => p.id === id))
      .slice(0, 3)

    if (validSelected.length === 0) {
      setAiError('Upload and select at least 1 product photo (up to 3) before generating.')
      return
    }

    setGeneratingAi(true)
    const res = await postJson<{ generated?: GeneratedListingDraft }>(
      '/api/listings/ai-generate',
      { photoIds: validSelected },
    )
    setGeneratingAi(false)

    if (!res.ok || !res.data?.generated) {
      setAiError(res.message ?? 'AI listing generation failed. Please try again.')
      return
    }

    const hasExistingManualContent =
      title.trim().length > 0 || description.trim().length > 0

    if (hasExistingManualContent) {
      setPendingAiDraft(res.data.generated)
    } else {
      applyGeneratedDraft(res.data.generated)
    }
  }

  function handleAppendHighlightsToDescription() {
    const clean = aiHighlights.map((h) => h.trim()).filter(Boolean)
    if (clean.length === 0) return
    const block = `Key highlights:\n${clean.map((h) => `- ${h}`).join('\n')}`
    setDescription((prev) => {
      const trimmed = prev.trim()
      return trimmed ? `${trimmed}\n\n${block}` : block
    })
    notify({ title: 'Highlights added to description', variant: 'info' })
  }

  async function handleEvidenceUpload(files: FileList | null) {
    if (!files || files.length === 0) return
    setFormError(null)
    if (evidenceFiles.length + files.length > 10) {
      setFormError('Maximum 10 ownership evidence files allowed.')
      return
    }
    setUploadingEvidence(true)
    const uploaded: StoredFileDto[] = []
    for (const f of Array.from(files)) {
      const stored = await uploadAsset(evidenceKind, f)
      if (stored) uploaded.push(stored)
    }
    setUploadingEvidence(false)
    if (uploaded.length > 0) {
      setEvidenceFiles((prev) => [...prev, ...uploaded].slice(0, 10))
      notify({ title: 'Ownership evidence uploaded privately', variant: 'success' })
    }
  }

  function movePhoto(index: number, delta: -1 | 1) {
    setPhotos((prev) => {
      const target = index + delta
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      if (item) copy.splice(target, 0, item)
      return copy
    })
  }

  async function handleDraftOrSubmit(submit: boolean) {
    setFormError(null)
    setFieldErrors({})

    const payload = {
      title,
      description,
      price: price.trim() === '' ? null : Number(price),
      condition: condition || null,
      categoryId,
      serialNumber,
      ownershipNotes,
      photoIds: photos.map((p) => p.id),
      evidenceFileIds: evidenceFiles.map((e) => e.id),
      submit,
    }

    if (submit) {
      const parsed = submitListingFieldsSchema.safeParse(payload)
      if (!parsed.success) {
        const errs: Record<string, string[]> = {}
        for (const issue of parsed.error.issues) {
          const k = issue.path.join('.') || '_form'
          errs[k] ??= []
          errs[k].push(issue.message)
        }
        setFieldErrors(errs)
        setFormError('Complete all required fields, photos, and ownership evidence before submitting.')
        return
      }
    }

    setSaving(true)
    let res
    if (!initialListing) {
      res = await postJson<{ listing: SellerListingDto }>('/api/listings', payload)
    } else if (submit) {
      res = await postJson<{ listing: SellerListingDto }>(
        `/api/listings/${initialListing.id}/submit`,
        payload,
      )
    } else {
      const rawRes = await fetch(`/api/listings/${initialListing.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = (await rawRes.json().catch(() => ({}))) as {
        listing?: SellerListingDto
        error?: { message?: string; fieldErrors?: Record<string, string[]> }
      }
      res = rawRes.ok
        ? { ok: true, status: rawRes.status, data: json as { listing: SellerListingDto } }
        : {
            ok: false,
            status: rawRes.status,
            message: json.error?.message,
            fieldErrors: json.error?.fieldErrors,
          }
    }
    setSaving(false)

    if (!res.ok) {
      setFormError(res.message ?? 'Could not save listing.')
      if (res.fieldErrors) setFieldErrors(res.fieldErrors)
      return
    }

    notify({
      title: submit ? 'Listing submitted for review' : 'Draft saved',
      variant: 'success',
    })
    router.push('/dashboard/listings')
    router.refresh()
  }

  async function handleNonMaterialSave() {
    if (!initialListing) return
    setFormError(null)
    setSavingNonMaterial(true)
    const rawRes = await fetch(`/api/listings/${initialListing.id}/non-material`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        price: Number(price),
        condition,
        availability,
      }),
    })
    const json = (await rawRes.json().catch(() => ({}))) as {
      error?: { message?: string }
    }
    setSavingNonMaterial(false)

    if (!rawRes.ok) {
      notify({
        title: 'Quick update failed',
        description: json.error?.message ?? 'Check price and condition values.',
        variant: 'error',
      })
      return
    }
    notify({
      title: 'Live listing updated',
      description: 'Price, condition, and availability updated immediately.',
      variant: 'success',
    })
    router.refresh()
  }

  async function handleSubmitRevision() {
    if (!initialListing) return
    setFormError(null)
    setFieldErrors({})
    setSaving(true)
    const res = await postJson<{ listing: SellerListingDto }>(
      `/api/listings/${initialListing.id}/revision`,
      {
        title,
        description,
        categoryId,
        serialNumber,
        ownershipNotes,
        photoIds: photos.map((p) => p.id),
        evidenceFileIds: evidenceFiles.map((e) => e.id),
      },
    )
    setSaving(false)

    if (!res.ok) {
      setFormError(res.message ?? 'Could not submit revision.')
      if (res.fieldErrors) setFieldErrors(res.fieldErrors)
      return
    }

    notify({
      title: 'Revision submitted',
      description: 'Your live listing stays visible while changes are reviewed.',
      variant: 'success',
    })
    router.refresh()
  }

  async function handleWithdrawRevision() {
    if (!initialListing || !activeRevision) return
    setWithdrawingRev(true)
    const rawRes = await fetch(`/api/listings/${initialListing.id}/revision`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ revisionId: activeRevision.id }),
    })
    setWithdrawingRev(false)
    setConfirmWithdrawRev(false)

    if (!rawRes.ok) {
      notify({ title: 'Could not withdraw revision', variant: 'error' })
      return
    }

    notify({ title: 'Revision withdrawn', variant: 'info' })
    router.refresh()
  }

  return (
    <div className="space-y-6">
      {initialListing?.rejectionReason ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="font-semibold">Listing Rejected</p>
          <p className="mt-1">{initialListing.rejectionReason}</p>
        </div>
      ) : null}

      {initialListing?.infoRequestMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">Administrator Requested Information</p>
          <p className="mt-1">{initialListing.infoRequestMessage}</p>
        </div>
      ) : null}

      {isApprovedMode ? (
        <>
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#0f4c81]" aria-hidden="true" />
            <div>
              <p className="font-semibold">
                Your live listing stays visible while changes are reviewed.
              </p>
              <p className="mt-0.5 text-xs text-sky-900">
                Price, condition, and availability apply immediately. Material edits (title,
                description, category, photos, serial/evidence) create a revision for admin review.
              </p>
            </div>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Non-Material Changes (Immediate)</CardTitle>
                  <CardDescription>Updates apply to your live approved listing immediately.</CardDescription>
                </div>
                <StatusBadge status={availability} />
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="quickPrice" required>
                  Price (PKR)
                </Label>
                <Input
                  id="quickPrice"
                  type="number"
                  min={1}
                  className="mt-1"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="quickCondition" required>
                  Condition
                </Label>
                <Select
                  id="quickCondition"
                  className="mt-1"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                >
                  {LISTING_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="quickAvailability" required>
                  Availability
                </Label>
                <Select
                  id="quickAvailability"
                  className="mt-1"
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as ListingAvailability)}
                >
                  <option value="ACTIVE">Active (Available)</option>
                  <option value="SOLD">Sold</option>
                </Select>
              </div>

              <div className="sm:col-span-3 flex justify-end">
                <Button onClick={handleNonMaterialSave} loading={savingNonMaterial}>
                  Apply Non-Material Changes
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}

      {isApprovedMode && activeRevision ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div>
            <div className="flex items-center gap-2">
              <p className="font-semibold">Open Revision (#{activeRevision.id})</p>
              <StatusBadge status={activeRevision.status} />
            </div>
            <p className="mt-0.5 text-xs">
              {activeRevision.status === 'PENDING'
                ? 'You can update or withdraw this pending revision.'
                : 'This revision is currently under admin review.'}
            </p>
            {activeRevision.status === 'PENDING' && activeRevision.reason ? (
              <p className="mt-2 rounded-lg border border-amber-300 bg-white/80 px-3 py-2 text-xs font-medium text-amber-950">
                Administrator requested info: {activeRevision.reason}
              </p>
            ) : null}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setConfirmWithdrawRev(true)}
            disabled={withdrawingRev}
          >
            Withdraw Revision
          </Button>
        </div>
      ) : null}

      {isApprovedMode && rejectedRevision ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="font-semibold">Previous Revision Rejected</p>
          <p className="mt-1">{rejectedRevision.reason ?? 'No reason recorded.'}</p>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>
                {isApprovedMode
                  ? 'Material Changes (Reviewed via Revision)'
                  : initialListing
                    ? 'Edit Listing'
                    : 'Listing Details'}
              </CardTitle>
              <CardDescription>
                Plain text only; HTML or Markdown is not rendered.
              </CardDescription>
            </div>
            {aiGenerated ? (
              <Badge variant="info" className="inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                AI-generated draft — review before saving
              </Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {formError}
            </div>
          ) : null}

          <div>
            <Label htmlFor="listingTitle" required>
              Title
            </Label>
            <Input
              id="listingTitle"
              className="mt-1"
              placeholder="e.g. Apple MacBook Pro 14 M3 Pro (16GB / 512GB)"
              value={title}
              hasError={Boolean(fieldErrors.title)}
              onChange={(e) => setTitle(e.target.value)}
            />
            <FieldError message={fieldErrors.title?.[0]} />
          </div>

          <div>
            <Label htmlFor="listingDescription" required>
              Description (plain text)
            </Label>
            <Textarea
              id="listingDescription"
              rows={5}
              className="mt-1"
              placeholder="Describe exact item condition, specs, included accessories, and meetup city..."
              value={description}
              hasError={Boolean(fieldErrors.description)}
              onChange={(e) => setDescription(e.target.value)}
            />
            <FieldError message={fieldErrors.description?.[0]} />
          </div>

          {aiHighlights.length > 0 ? (
            <div className="space-y-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-950">
                  <Sparkles className="h-3.5 w-3.5 text-[#0f4c81]" aria-hidden="true" />
                  AI-Suggested Key Highlights (Editable Reference)
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAppendHighlightsToDescription}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add to Description
                  </Button>
                  <button
                    type="button"
                    onClick={() => setAiHighlights([])}
                    aria-label="Dismiss AI highlights"
                    className="rounded p-1 text-slate-500 hover:bg-sky-100 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                {aiHighlights.map((highlight, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      value={highlight}
                      aria-label={`Highlight ${index + 1}`}
                      onChange={(e) =>
                        setAiHighlights((prev) =>
                          prev.map((item, i) => (i === index ? e.target.value : item)),
                        )
                      }
                      className="h-8 bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAiHighlights((prev) => prev.filter((_, i) => i !== index))
                      }
                      aria-label={`Remove highlight ${index + 1}`}
                      className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {!isApprovedMode ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="listingPrice" required>
                  Price (integer PKR)
                </Label>
                <Input
                  id="listingPrice"
                  type="number"
                  min={1}
                  className="mt-1"
                  placeholder="150000"
                  value={price}
                  hasError={Boolean(fieldErrors.price)}
                  onChange={(e) => setPrice(e.target.value)}
                />
                <FieldError message={fieldErrors.price?.[0]} />
              </div>

              <div>
                <Label htmlFor="listingCondition" required>
                  Condition
                </Label>
                <Select
                  id="listingCondition"
                  className="mt-1"
                  value={condition}
                  hasError={Boolean(fieldErrors.condition)}
                  onChange={(e) => setCondition(e.target.value)}
                >
                  {LISTING_CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_LABELS[c]}
                    </option>
                  ))}
                </Select>
                <FieldError message={fieldErrors.condition?.[0]} />
              </div>
            </div>
          ) : null}

          <CategoryPicker
            categories={categories}
            selectedCategoryId={categoryId}
            onSelect={(id) => setCategoryId(id)}
            error={fieldErrors.categoryId?.[0]}
          />

          <div className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Product Photographs (1–8 images)
                </h3>
                <p className="text-xs text-slate-500">
                  The first photograph is the cover image. Use arrows to reorder.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {uploadingPhoto ? 'Uploading...' : 'Add Photos'}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploadingPhoto || photos.length >= 8}
                  onChange={(e) => {
                    void handlePhotoUpload(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            <FieldError message={fieldErrors.photoIds?.[0]} />

            {photos.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <Badge variant={idx === 0 ? 'info' : 'neutral'}>
                        {idx === 0 ? 'Cover' : `#${idx + 1}`}
                      </Badge>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePhoto(idx, -1)}
                          aria-label="Move photo up"
                          className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === photos.length - 1}
                          onClick={() => movePhoto(idx, 1)}
                          aria-label="Move photo down"
                          className="rounded p-1 text-slate-600 hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                            setSelectedAiPhotoIds((prev) => prev.filter((id) => id !== photo.id))
                          }}
                          aria-label="Remove photo"
                          className="rounded p-1 text-red-700 hover:bg-red-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/files/${photo.id}`}
                      alt={photo.originalName}
                      className="h-32 w-full rounded-lg border border-slate-200 bg-white object-cover"
                    />
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={selectedAiPhotoIds.includes(photo.id)}
                        onChange={() => toggleAiPhotoSelection(photo.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0f4c81]"
                      />
                      <span>Use for AI analysis</span>
                    </label>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <Sparkles className="h-4 w-4 text-[#0f4c81]" aria-hidden="true" />
                    Create your listing with AI
                  </p>
                  <p className="text-xs text-slate-600">
                    Upload product photos and let AI help you write your listing. Select 1–3 photos
                    above ({selectedAiPhotoIds.filter((id) => photos.some((p) => p.id === id)).length}{' '}
                    selected).
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={generatingAi}
                  disabled={
                    photos.length === 0 ||
                    selectedAiPhotoIds.filter((id) => photos.some((p) => p.id === id)).length === 0
                  }
                  onClick={handleGenerateWithAi}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {aiGenerated ? 'Regenerate with AI' : 'Generate with AI'}
                </Button>
              </div>
              {aiError ? (
                <div
                  role="alert"
                  className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {aiError}
                </div>
              ) : null}
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-100 pt-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Ownership Evidence (Private — Admin &amp; Owner Only)
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                Provide at least one ownership evidence document (invoice/receipt, warranty,
                handwritten-note photo, or other proof). A receipt is not mandatory, and a serial
                number alone is not sufficient.
              </p>
            </div>

            <div>
              <Label htmlFor="serialNumber">Serial Number (optional)</Label>
              <Input
                id="serialNumber"
                className="mt-1"
                placeholder="Optional device serial / IMEI"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Label htmlFor="evidenceKind">Evidence Type</Label>
                <Select
                  id="evidenceKind"
                  className="mt-1"
                  value={evidenceKind}
                  onChange={(e) => setEvidenceKind(e.target.value as FileKind)}
                >
                  {EVIDENCE_KIND_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50">
                <Upload className="h-4 w-4" aria-hidden="true" />
                {uploadingEvidence ? 'Uploading...' : 'Upload Evidence'}
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="sr-only"
                  disabled={uploadingEvidence}
                  onChange={(e) => {
                    void handleEvidenceUpload(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            <FieldError message={fieldErrors.evidenceFileIds?.[0]} />

            {evidenceFiles.length > 0 ? (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {evidenceFiles.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-[#0f4c81]" aria-hidden="true" />
                      <div className="min-w-0">
                        <a
                          href={`/api/files/${ev.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate font-medium text-[#0f4c81] hover:underline"
                        >
                          {ev.originalName}
                        </a>
                        <span className="text-xs text-slate-500">{ev.kind}</span>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setEvidenceFiles((prev) => prev.filter((item) => item.id !== ev.id))
                      }
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div>
              <Label htmlFor="ownershipNotes">Ownership Notes</Label>
              <Textarea
                id="ownershipNotes"
                rows={3}
                className="mt-1"
                placeholder="Explain where/when purchased or describe your ownership proof..."
                value={ownershipNotes}
                onChange={(e) => setOwnershipNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
            <Button variant="outline" onClick={() => router.push('/dashboard/listings')}>
              Cancel
            </Button>

            {isApprovedMode ? (
              <Button
                onClick={handleSubmitRevision}
                loading={saving}
                disabled={activeRevision?.status === 'UNDER_REVIEW'}
              >
                {activeRevision ? 'Update Pending Revision' : 'Submit Changes for Review'}
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={() => handleDraftOrSubmit(false)}
                  loading={saving}
                >
                  Save Draft
                </Button>
                <Button onClick={() => handleDraftOrSubmit(true)} loading={saving}>
                  Submit for Approval
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmWithdrawRev}
        onClose={() => setConfirmWithdrawRev(false)}
        onConfirm={handleWithdrawRevision}
        title="Withdraw open revision?"
        description="Your currently approved live listing will remain unchanged."
        confirmLabel="Withdraw Revision"
        destructive
        loading={withdrawingRev}
      />

      <ConfirmDialog
        open={Boolean(pendingAiDraft)}
        onClose={() => setPendingAiDraft(null)}
        onConfirm={() => {
          if (pendingAiDraft) applyGeneratedDraft(pendingAiDraft)
        }}
        title="Replace existing listing details?"
        description="Your form already contains a title or description. Replacing them will overwrite those fields with the AI-generated draft (nothing is saved until you click Save Draft or Submit)."
        confirmLabel="Replace Fields"
      />
    </div>
  )
}
